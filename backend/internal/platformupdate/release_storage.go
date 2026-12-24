package platformupdate

import (
	"context"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"syscall"
)

var releaseName = regexp.MustCompile(`^build-[1-9][0-9]*-[1-9][0-9]*-[a-f0-9]{12}$`)

func (m *Manager) protectedReleases() (map[string]string, error) {
	current, err := m.currentPath()
	if err != nil || !m.releasePath(current) {
		return nil, errStorageUnavailable
	}
	protected := map[string]string{current: "current"}
	if p := m.state.Previous; p != "" {
		if !m.releasePath(p) {
			return nil, errStorageUnavailable
		}
		protected[p] = "previous"
	}
	previousLink := filepath.Join(m.cfg.Root, "previous")
	if _, err := os.Lstat(previousLink); !os.IsNotExist(err) {
		p, err := filepath.EvalSymlinks(previousLink)
		if err != nil || !m.releasePath(p) {
			return nil, errStorageUnavailable
		}
		protected[p] = "previous"
	}
	// Fixed order makes the inventory ETag stable even if both point at the same release.
	for i, link := range []string{m.consoleCurrent(), m.consolePrevious()} {
		reason := []string{"console", "previousConsole"}[i]
		if _, err := os.Lstat(link); os.IsNotExist(err) {
			continue
		}
		dir, ok := m.releaseOfConsoleLink(link)
		if !ok {
			return nil, errStorageUnavailable
		}
		if protected[dir] == "" {
			protected[dir] = reason
		}
	}
	return protected, nil
}

// Resolve only actual references on the unprivileged side. Return opaque
// directory keys. They can veto deletion, never select an installation path.
func ReleaseReference(path string) string {
	for p := filepath.Clean(path); p != filepath.Dir(p); p = filepath.Dir(p) {
		if name := filepath.Base(p); releaseName.MatchString(name) && filepath.Base(filepath.Dir(p)) == "releases" {
			return storageDigest(name)
		}
	}
	return ""
}

func releaseTree(ctx context.Context, dir string, manifest Manifest) (int64, bool) {
	var size int64
	var dev uint64
	seen := 0
	err := filepath.WalkDir(dir, func(path string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil || ctx.Err() != nil {
			return errStorageUnavailable
		}
		info, err := entry.Info()
		if err != nil {
			return errStorageUnavailable
		}
		stat, ok := info.Sys().(*syscall.Stat_t)
		if !ok {
			return errStorageUnavailable
		}
		if dir == path {
			dev = uint64(stat.Dev)
		}
		if uint64(stat.Dev) != dev || stat.Uid != uint32(os.Geteuid()) || info.Mode().Perm()&0022 != 0 {
			return errStorageChanged
		}
		if entry.IsDir() {
			if path != dir && (entry.Name() == "data" || entry.Name() == "themes" || entry.Name() == "site") && filepath.Dir(path) == dir {
				return errStorageChanged
			}
			return nil
		}
		if !info.Mode().IsRegular() || stat.Nlink != 1 {
			return errStorageChanged
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil {
			return err
		}
		if rel != "release.json" {
			if manifest.Files[rel] == "" || strings.HasPrefix(rel, "data/") || strings.HasPrefix(rel, "themes/") || strings.HasPrefix(rel, "site/") || strings.HasPrefix(rel, "node_modules/") {
				return errStorageChanged
			}
			seen++
		}
		size += info.Size()
		return nil
	})
	return size, err == nil && seen == len(manifest.Files)
}

func (m *Manager) releaseInventory(ctx context.Context, refs []string) ([]StorageItem, error) {
	protected, err := m.protectedReleases()
	if err != nil {
		return nil, err
	}
	base := filepath.Join(m.cfg.Root, "releases")
	entries, err := os.ReadDir(base)
	if err != nil {
		return nil, err
	}
	items := []StorageItem{}
	for _, entry := range entries {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		if !entry.IsDir() || strings.HasPrefix(entry.Name(), ".") {
			continue
		}
		dir := filepath.Join(base, entry.Name())
		item := StorageItem{ID: storageDigest(entry.Name()), Protected: "unmanaged", dir: dir}
		if releaseName.MatchString(entry.Name()) {
			info, err := os.Lstat(filepath.Join(dir, "release.json"))
			if err == nil && info.Mode().IsRegular() && info.Size() <= 4<<20 {
				manifest, err := readManifest(dir)
				v := manifest.Version
				_, validVersion := productVersion(v.Version)
				if err == nil && validVersion && manifest.Format == 1 && manifest.Repository == m.cfg.Repository && shaPattern.MatchString(v.Commit) &&
					entry.Name() == releaseTag(v)+"-"+v.Commit[:12] {
					item.Label = fmt.Sprintf("%s  %s", displayProductVersion(v.Version), entry.Name())
					item.CreatedAt = v.CreatedAt
					item.version = v
					size, regular := releaseTree(ctx, dir, manifest)
					if regular {
						item.Bytes = size
						item.Protected = ""
					}
					if slices.Contains(refs, storageDigest(entry.Name())) {
						item.Protected = "dependency"
					}
					item.ID = storageDigest([]any{entry.Name(), manifest})
				}
			}
		}
		if reason := protected[dir]; reason != "" {
			item.Protected = reason
		}
		items = append(items, item)
	}
	return items, nil
}

func (m *Manager) removeRelease(item StorageItem, refs []string) error {
	protected, err := m.protectedReleases()
	if err != nil || protected[item.dir] != "" || slices.Contains(refs, ReleaseReference(item.dir)) || !m.releasePath(item.dir) {
		return errStorageChanged
	}
	manifest, err := readManifest(item.dir)
	name := filepath.Base(item.dir)
	if err != nil || !releaseName.MatchString(name) || item.ID != storageDigest([]any{name, manifest}) {
		return errStorageChanged
	}
	root, err := os.OpenRoot(filepath.Join(m.cfg.Root, "releases"))
	if err != nil {
		return err
	}
	defer root.Close()
	if err = root.RemoveAll(name); err != nil {
		return err
	}
	if _, err = root.Lstat(name); !os.IsNotExist(err) {
		return errStorageUnavailable
	}
	return nil
}

// Count regular-file lengths only. The backup directory and its contents are
// never storage items, and symlinks never extend the accounting scope.
func backupBytes(ctx context.Context, root string) *int64 {
	base := filepath.Join(root, "backups")
	info, err := os.Lstat(base)
	if err != nil || !info.IsDir() {
		return nil
	}
	var total int64
	err = filepath.WalkDir(base, func(_ string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if !entry.Type().IsRegular() {
			return nil
		}
		file, err := entry.Info()
		if err != nil {
			return err
		}
		total += file.Size()
		return nil
	})
	if err != nil {
		return nil
	}
	return &total
}
