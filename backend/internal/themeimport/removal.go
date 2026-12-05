package themeimport

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

const originFile = ".fuyao-theme-origin.json"

type packageOrigin struct {
	Repository string `json:"repository"`
	Commit     string `json:"commit"`
	ThemePath  string `json:"themePath"`
}

func (m *Manager) VersionReferences(ctx context.Context, id, actorID, platformThemeID uuid.UUID) ([]store.ThemeVersionReference, error) {
	return m.store.ThemeVersionReferences(ctx, id, actorID, platformThemeID, m.packagePath)
}

func (m *Manager) Remove(ctx context.Context, auth store.AuthSession, id, platformThemeID uuid.UUID) error {
	m.mu.Lock()
	if m.busy {
		m.mu.Unlock()
		return ErrBusy
	}
	m.busy = true
	m.mu.Unlock()
	defer func() {
		m.mu.Lock()
		m.busy = false
		m.mu.Unlock()
	}()
	return m.store.WithThemePackageLock(ctx, func() error {
		removal, err := m.store.BeginThemeRemoval(ctx, auth, id, platformThemeID, m.packagePath)
		if err != nil {
			return err
		}
		m.mu.Lock()
		if task, ok := m.tasks[removal.ThemeID]; ok && task.Version == removal.Version {
			delete(m.tasks, removal.ThemeID)
		}
		m.mu.Unlock()
		if removal.PackagePath == "" {
			return nil
		}
		if err := m.removePackage(removal); err != nil {
			return err
		}
		return m.store.CompleteThemePackageRemoval(ctx, id)
	})
}

// packagePath recognizes installer-owned roots by their exact catalog layout
// and the installed manifest digest. Older packages lack an origin receipt,
// so the trusted installation directory and manifest bind them.
func (m *Manager) packagePath(theme model.Theme) (string, error) {
	rel, err := filepath.Rel(m.root, theme.SourcePath)
	if err != nil || !filepath.IsLocal(rel) {
		return "", nil
	}
	sourceID, rest, ok := strings.Cut(filepath.ToSlash(rel), "/")
	if !ok || sourceID != theme.ThemeID || !idPattern.MatchString(sourceID) {
		return "", nil
	}
	commit, themePath, nested := strings.Cut(rest, "/")
	if !commitPattern.MatchString(commit) || nested && !validPath(themePath) {
		return "", nil
	}
	if !nested {
		themePath = "."
	}
	root, err := os.OpenRoot(m.root)
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	defer root.Close()
	source, err := openPackageDirectory(root, sourceID)
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	defer source.Close()
	checkout, err := openPackageDirectory(source, commit)
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	defer checkout.Close()
	canonical, err := filepath.EvalSymlinks(theme.SourcePath)
	if err != nil {
		return "", err
	}
	if canonical != theme.SourcePath {
		return "", errors.New("installed theme root has been redirected")
	}
	manifest, err := readPackageDocument(checkout, filepath.Join(filepath.FromSlash(themePath), "theme.json"))
	if err != nil {
		return "", err
	}
	digest := sha256.Sum256(manifest)
	if !bytes.Equal(digest[:], theme.ManifestDigest) {
		return "", errors.New("installed theme manifest differs from the registered version")
	}
	origin, err := readPackageDocument(checkout, originFile)
	if err == nil {
		var receipt packageOrigin
		if err := json.Unmarshal(origin, &receipt); err != nil || !repoPattern.MatchString(receipt.Repository) ||
			receipt.Commit != commit || receipt.ThemePath != themePath {
			return "", errors.New("installed theme origin does not match its package")
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	return filepath.Join(m.root, sourceID, commit), nil
}

func (m *Manager) removePackage(removal store.ThemePackageRemoval) error {
	rel, err := filepath.Rel(m.root, removal.PackagePath)
	if err != nil {
		return err
	}
	sourceID, commit, ok := strings.Cut(filepath.ToSlash(rel), "/")
	if !ok || sourceID != removal.ThemeID || !idPattern.MatchString(sourceID) || !commitPattern.MatchString(commit) {
		return errors.New("pending theme package is outside the managed installation root")
	}
	root, err := os.OpenRoot(m.root)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer root.Close()
	source, err := openPackageDirectory(root, sourceID)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer source.Close()
	info, err := source.Lstat(commit)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return errors.New("pending theme package is no longer an installed directory")
	}
	return source.RemoveAll(commit)
}

func openPackageDirectory(root *os.Root, name string) (*os.Root, error) {
	info, err := root.Lstat(name)
	if err != nil {
		return nil, err
	}
	if !info.IsDir() {
		return nil, errors.New("installed theme path is not a directory")
	}
	dir, err := root.OpenRoot(name)
	if err != nil {
		return nil, err
	}
	opened, err := dir.Stat(".")
	if err != nil || !os.SameFile(info, opened) {
		_ = dir.Close()
		return nil, errors.New("installed theme directory changed")
	}
	return dir, nil
}

func readPackageDocument(root *os.Root, name string) ([]byte, error) {
	info, err := root.Lstat(name)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > manifestLimit {
		return nil, errors.New("invalid installed theme document")
	}
	file, err := root.Open(name)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	return io.ReadAll(io.LimitReader(file, manifestLimit+1))
}
