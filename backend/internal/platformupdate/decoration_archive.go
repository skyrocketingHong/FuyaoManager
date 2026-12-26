package platformupdate

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
)

const decorationContract = "fuyao.decorations.browser/v1"

type decorationPointer struct {
	Contract string `json:"contract"`
	Version  string `json:"version"`
}

type decorationManifest struct {
	decorationPointer
	Files map[string]string `json:"files"`
}

func validDecorationVersion(version string) bool {
	_, valid := productVersion(version)
	return valid && len(version) <= 48 && !strings.ContainsAny(version, "-+")
}

// The updater owns every directory and file. The serving account has read access
// only. Never inspect an existing version through links or writable directories.
func trustedDecorationEntry(info os.FileInfo, dir bool) bool {
	stat, ok := info.Sys().(*syscall.Stat_t)
	return ok && stat.Uid == uint32(os.Geteuid()) && info.Mode().Perm()&0022 == 0 &&
		((dir && info.IsDir()) || (!dir && info.Mode().IsRegular() && stat.Nlink == 1))
}

func (m *Manager) decorationsDir() string { return filepath.Join(m.cfg.Root, "decorations") }

func (m *Manager) decorationRoot() error {
	if !m.cfg.Decorations {
		return errors.New("decoration updates are not configured")
	}
	for _, path := range []string{m.cfg.Root, m.decorationsDir(), filepath.Join(m.decorationsDir(), "versions")} {
		info, err := os.Lstat(path)
		if err != nil || !trustedDecorationEntry(info, true) {
			return errors.New("the decoration directories must be owned by the updater and read-only to the service")
		}
	}
	return nil
}

func decodeDecorationPointer(data []byte) (string, error) {
	var pointer decorationPointer
	var fields map[string]json.RawMessage
	if json.Unmarshal(data, &pointer) != nil || json.Unmarshal(data, &fields) != nil || len(fields) != 2 ||
		fields["contract"] == nil || fields["version"] == nil || pointer.Contract != decorationContract || !validDecorationVersion(pointer.Version) {
		return "", errors.New("invalid decoration pointer")
	}
	return pointer.Version, nil
}

func (m *Manager) currentDecoration() (string, error) {
	if err := m.decorationRoot(); err != nil {
		return "", err
	}
	path := filepath.Join(m.decorationsDir(), "current.json")
	info, err := os.Lstat(path)
	if errors.Is(err, os.ErrNotExist) {
		return "", nil // The built-in package is active.
	}
	if err != nil || !trustedDecorationEntry(info, false) || info.Size() > 1024 {
		return "", errors.New("unsafe decoration pointer")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", errors.New("could not read the decoration pointer")
	}
	return decodeDecorationPointer(data)
}

func (m *Manager) switchDecoration(expected, target string) error {
	active, err := m.currentDecoration()
	if err != nil || active != expected {
		return errors.New("decoration pointer changed after confirmation")
	}
	pointer := filepath.Join(m.decorationsDir(), "current.json")
	if target == "" {
		if err := os.Remove(pointer); err != nil {
			return err
		}
		dir, err := os.Open(m.decorationsDir())
		if err != nil {
			return err
		}
		defer dir.Close()
		return dir.Sync()
	}
	if !validDecorationVersion(target) {
		return errors.New("invalid decoration version")
	}
	return atomicJSONMode(pointer, decorationPointer{decorationContract, target}, 0644)
}

var decorationFile = regexp.MustCompile(`^(index\.js|runtime/index\.js|style\.css|NOTICE\.md|licenses/[a-zA-Z0-9._-]+\.txt|packs/decoration\.(seasonal|festivals|snow)/assets/(?:[a-z][a-z0-9-]*/){0,2}[a-z][a-z0-9-]*\.(svg|png))$`)

// A manifest digest binds a rollback to the exact release that was active before
// the switch, even if someone later replaces both a file and its manifest.
func inspectDecoration(dir, version string) (string, error) {
	info, err := os.Lstat(dir)
	if !validDecorationVersion(version) || err != nil || !trustedDecorationEntry(info, true) {
		return "", errors.New("invalid decoration version directory")
	}
	path := filepath.Join(dir, "release.json")
	info, err = os.Lstat(path)
	if err != nil || !trustedDecorationEntry(info, false) || info.Size() > 1<<20 {
		return "", errors.New("invalid decoration release manifest")
	}
	data, err := os.ReadFile(path)
	var manifest decorationManifest
	if err != nil || json.Unmarshal(data, &manifest) != nil || manifest.Contract != decorationContract ||
		manifest.Version != version || manifest.Files["index.js"] == "" || manifest.Files["runtime/index.js"] == "" || manifest.Files["style.css"] == "" {
		return "", errors.New("decoration package identity or required resources do not match")
	}
	var size int64
	err = filepath.WalkDir(dir, func(p string, entry os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		info, err := entry.Info()
		if err != nil || !trustedDecorationEntry(info, entry.IsDir()) {
			return errors.New("unsafe decoration release entry")
		}
		if entry.IsDir() || p == path {
			return nil
		}
		name, err := filepath.Rel(dir, p)
		size += info.Size()
		if err != nil || !decorationFile.MatchString(name) || manifest.Files[name] == "" || info.Size() == 0 || size > 64<<20 {
			return errors.New("invalid or unlisted decoration file")
		}
		f, err := os.Open(p)
		if err != nil {
			return err
		}
		defer f.Close()
		hash := sha256.New()
		if _, err := io.Copy(hash, f); err != nil || hex.EncodeToString(hash.Sum(nil)) != manifest.Files[name] {
			return errors.New("decoration file digest mismatch")
		}
		delete(manifest.Files, name)
		return nil
	})
	if err != nil || len(manifest.Files) != 0 {
		return "", errors.New("incomplete, unsafe or modified decoration release")
	}
	return digestOf(data), nil
}

func digestOf(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func (m *Manager) inspectDecoration(version string) (string, error) {
	if err := m.decorationRoot(); err != nil {
		return "", err
	}
	if version == "" {
		return "", nil
	}
	if !validDecorationVersion(version) {
		return "", errors.New("invalid decoration version")
	}
	return inspectDecoration(filepath.Join(m.decorationsDir(), "versions", version), version)
}

func (m *Manager) installDecoration(archive, version string) error {
	if err := m.decorationRoot(); err != nil {
		return err
	}
	if !validDecorationVersion(version) {
		return errors.New("invalid decoration version")
	}
	versions := filepath.Join(m.decorationsDir(), "versions")
	work, err := os.MkdirTemp(versions, ".install-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(work)
	if err := extractPackage(archive, work, version); err != nil {
		return err
	}
	source := filepath.Join(work, version)
	digest, err := inspectDecoration(source, version)
	if err != nil {
		return err
	}
	target := filepath.Join(versions, version)
	if _, err := os.Lstat(target); !errors.Is(err, os.ErrNotExist) {
		if existing, err := inspectDecoration(target, version); err != nil || existing != digest {
			return errors.New("a different decoration package already uses that version")
		}
		return nil
	}
	return os.Rename(source, target)
}
