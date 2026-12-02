package caddymanage

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/publicationmedia"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/staticpackage"
)

var publishMarkerPattern = regexp.MustCompile(`^__FUYAO_PUBLISH_[A-Z0-9_]+__$`)

type publicationSeal struct {
	TreeDigest                                             string `json:",omitempty"`
	StaticSPAFallback                                      bool
	SiteID, ReleaseID, ManifestDigest, MediaManifestDigest string
	ArtifactKind                                           string
	ThemeID                                                string
	LayoutVersion                                          int
}

func (s publicationSeal) allowed(pub *Publication) bool {
	if s.ArtifactKind == staticpackage.Kind {
		return pub.AllowStaticPackage
	}
	return oneOf(s.ThemeID, pub.AllowedThemes...)
}

func validatePublication(value *Publication) error {
	if value == nil {
		return nil
	}
	if value.FallbackMarker != "" && value.FallbackMarker != PublicationFallbackMarker {
		return ErrPermission
	}
	if value.FallbackMarker == "" && !value.ExistingRouting {
		return ErrUnsupported
	}
	if !canonicalUUID(value.SiteID) || value.SourceUID == 0 || (len(value.AllowedThemes) == 0 && !value.AllowStaticPackage) || len(value.AllowedThemes) > 16 || len(value.Paths) == 0 || len(value.Paths) > 16 {
		return ErrPermission
	}
	for _, path := range []string{value.ReleasesRoot, value.BuildsRoot} {
		if !filepath.IsAbs(path) || filepath.Clean(path) != path || path == "/" {
			return ErrPermission
		}
	}
	seen := map[string]bool{}
	artifact := false
	for _, path := range value.Paths {
		if !publishMarkerPattern.MatchString(path.Marker) || seen[path.Marker] || path.Preserve == "" || strings.Contains(path.Preserve, "__FUYAO_") {
			return ErrPermission
		}
		seen[path.Marker] = true
		if path.MediaRelative == "" {
			artifact = true
			continue
		}
		if path.MediaRelative != "." && !oneOf(path.MediaRelative, publicationmedia.Paths...) {
			return ErrPermission
		}
	}
	if !artifact {
		return ErrPermission
	}
	for _, theme := range value.AllowedThemes {
		if !keyPattern.MatchString(theme) {
			return ErrPermission
		}
	}
	return nil
}

// A newly created entrance has only an empty managed directory. A registered
// legacy site or an acquired entrance can restore its retained original tree.
func (e *Engine) originalSiteReadable(ctx context.Context, p policy) bool {
	if p.Kind != "static" || p.Publication == nil || (p.entrance != nil && p.origin == nil) {
		return false
	}
	dir, err := publicationmedia.OpenDirectory(p.StaticRoot)
	if err != nil {
		return false
	}
	defer dir.Close()
	for _, name := range []string{"index.html", "index.txt"} {
		path := filepath.Join(p.StaticRoot, name)
		info, err := os.Lstat(path)
		if err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
			continue
		}
		if runner, ok := e.runner.(*SystemRunner); ok {
			if runner.readable(ctx, path) {
				return true
			}
			continue
		}
		file, err := os.Open(path)
		if err == nil {
			_ = file.Close()
			return true
		}
	}
	return false
}

func (e *Engine) publicationRoot(key, release string) string {
	return filepath.Join(e.stateRoot, "releases", key, release)
}

func (e *Engine) renderPublication(p policy, settings Settings, release string) ([]byte, error) {
	if release == "" {
		return Render(p.Registration, settings, p.base)
	}
	if p.Publication == nil || !canonicalUUID(release) {
		return nil, ErrUnsupported
	}
	root := e.publicationRoot(p.SiteKey, release)
	var seal publicationSeal
	if e.readRecord(filepath.Join(root, "seal.json"), &seal) != nil || seal.SiteID != p.Publication.SiteID || seal.ReleaseID != release || !seal.allowed(p.Publication) {
		return nil, ErrConflict
	}
	paths := map[string]string{}
	for _, path := range p.Publication.Paths {
		target := filepath.Join(root, "site")
		if path.MediaRelative != "" {
			if seal.ArtifactKind == staticpackage.Kind {
				return nil, ErrUnsupported
			}
			target = filepath.Join(root, "media", filepath.FromSlash(path.MediaRelative))
		}
		if err := e.ancestors(target); err != nil {
			return nil, ErrPermission
		}
		paths[path.Marker] = strconv.Quote(target)
	}
	if seal.StaticSPAFallback {
		if p.Publication.FallbackMarker == "" {
			return nil, ErrUnsupported
		}
		paths[p.Publication.FallbackMarker] = staticPackageFallback
	} else if marker := p.Publication.FallbackMarker; marker != "" && seal.ArtifactKind != staticpackage.Kind {
		exists, err := e.sealedFallbackExists(filepath.Join(root, "site"))
		if err != nil {
			return nil, err
		}
		if exists {
			paths[marker] = publicationFallback
		}
	}
	return render(p.Registration, settings, p.base, paths)
}

func (e *Engine) sealedFallbackExists(root string) (bool, error) {
	if _, err := os.Lstat(filepath.Join(root, "200.html")); os.IsNotExist(err) {
		return false, nil
	} else if err != nil {
		return false, ErrPermission
	}
	dir, err := publicationmedia.OpenDirectory(root)
	if err != nil {
		return false, ErrPermission
	}
	defer dir.Close()
	file, err := publicationmedia.OpenFile(dir, "200.html", e.ownerUID)
	if err != nil {
		return false, ErrPermission
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || info.Mode().Perm()&0222 != 0 {
		return false, ErrPermission
	}
	return true, nil
}

func readPublicationFile(directory, name string, uid uint32, limit int64) ([]byte, error) {
	dir, err := publicationmedia.OpenDirectory(directory)
	if err != nil {
		return nil, ErrPermission
	}
	defer dir.Close()
	file, err := publicationmedia.OpenFile(dir, name, uid)
	if err != nil {
		return nil, ErrPermission
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, limit+1))
	if err != nil || int64(len(data)) > limit {
		return nil, ErrPermission
	}
	return data, nil
}

// sealPublication reads only the operator-bound site's release directory and
// the matching build's frozen media. No submitted pathname is ever opened.
// ASVS 8.2.2/5.3.2: tenant binding, UUID IDs and descriptor-relative reads.
func (e *Engine) sealPublication(ctx context.Context, p policy, request Request) error {
	pub := p.Publication
	if pub == nil || pub.SiteID != request.SiteID {
		return ErrUnsupported
	}
	destination := e.publicationRoot(p.SiteKey, request.ReleaseID)
	var existing publicationSeal
	if err := e.readRecord(filepath.Join(destination, "seal.json"), &existing); err == nil {
		if (request.OriginalDigest != "" && existing.TreeDigest != request.OriginalDigest) || existing.LayoutVersion != 1 || existing.SiteID != request.SiteID || existing.ReleaseID != request.ReleaseID || existing.ManifestDigest != request.ManifestDigest || existing.MediaManifestDigest != request.MediaManifestDigest || !existing.allowed(pub) {
			return ErrConflict
		}
		return nil
	} else if !os.IsNotExist(err) {
		return ErrPermission
	}
	artifactSource := filepath.Join(pub.ReleasesRoot, request.SiteID, request.ReleaseID)
	mediaSource := filepath.Join(pub.BuildsRoot, request.ReleaseID, "publication-media")
	releaseData, err := readPublicationFile(artifactSource, "release.json", pub.SourceUID, maxRequestBytes)
	if err != nil || Digest(releaseData) != request.ManifestDigest {
		return ErrConflict
	}
	var release struct {
		Contract      string `json:"contract"`
		ReleaseID     string `json:"releaseId"`
		SchemaVersion int    `json:"schemaVersion"`
		Theme         struct {
			ID      string `json:"id"`
			Version string `json:"version"`
		} `json:"theme"`
	}
	if json.Unmarshal(releaseData, &release) != nil || release.ReleaseID != request.ReleaseID || release.SchemaVersion != 1 {
		return ErrUnsupported
	}
	var pkg staticpackage.Release
	isStatic := release.Contract == staticpackage.Contract
	if isStatic {
		if !pub.AllowStaticPackage || request.MediaManifestDigest != "" || strictJSON(releaseData, &pkg) != nil || pkg.SiteID != request.SiteID {
			return ErrUnsupported
		}
		if request.OriginalDigest != "" && (pkg.Identity.TreeDigest != request.OriginalDigest || pkg.SPAFallback) {
			return ErrConflict
		}
		for _, slot := range pub.Paths {
			if slot.MediaRelative != "" {
				return ErrUnsupported
			}
		}
	} else if request.OriginalDigest != "" || release.Contract != "fuyao.theme.release/v1" || !oneOf(release.Theme.ID, pub.AllowedThemes...) {
		return ErrUnsupported
	}
	parent := filepath.Dir(destination)
	if err := e.ensureDir(parent, 0750); err != nil {
		return err
	}
	stage := filepath.Join(parent, ".staging-"+newID())
	if err := e.ensureDir(stage, 0750); err != nil {
		return err
	}
	defer publicationmedia.Remove(stage)
	if publicationmedia.CopyTree(ctx, artifactSource, filepath.Join(stage, "site"), pub.SourceUID) != nil {
		return ErrPermission
	}
	sealedRelease, err := os.ReadFile(filepath.Join(stage, "site", "release.json"))
	if err != nil || !bytes.Equal(sealedRelease, releaseData) {
		return ErrConflict
	}
	if isStatic {
		actual, err := staticpackage.Inspect(ctx, filepath.Join(stage, "site"), true)
		if err != nil || actual != pkg.Identity {
			return ErrConflict
		}
		if err := os.Remove(filepath.Join(stage, "site", "release.json")); err != nil {
			return ErrPermission
		}
	} else {
		mediaData, err := readPublicationFile(mediaSource, publicationmedia.ManifestName, pub.SourceUID, publicationmedia.MaxManifestBytes)
		if err != nil || Digest(mediaData) != request.MediaManifestDigest {
			return ErrConflict
		}
		var media publicationmedia.Manifest
		if strictJSON(mediaData, &media) != nil || media.Version != 1 || media.SiteID != request.SiteID || media.BuildID != request.ReleaseID || len(media.Files) > publicationmedia.MaxFiles {
			return ErrConflict
		}
		if publicationmedia.CopyTree(ctx, mediaSource, filepath.Join(stage, "media"), pub.SourceUID) != nil {
			return ErrPermission
		}
		sealedMedia, err := os.ReadFile(filepath.Join(stage, "media", publicationmedia.ManifestName))
		if err != nil || !bytes.Equal(sealedMedia, mediaData) {
			return ErrConflict
		}
		actual, err := publicationmedia.Inventory(filepath.Join(stage, "media"), request.SiteID, request.ReleaseID)
		if err != nil {
			return ErrConflict
		}
		a, _ := json.Marshal(actual)
		b, _ := json.Marshal(media)
		if !bytes.Equal(a, b) {
			return ErrConflict
		}
		if err := e.installPublishedMedia(ctx, stage, media); err != nil {
			return err
		}
	}
	if _, err := os.Stat(filepath.Join(stage, "site", "index.html")); err != nil {
		return ErrUnsupported
	}
	seal := publicationSeal{SiteID: request.SiteID, ReleaseID: request.ReleaseID, ManifestDigest: request.ManifestDigest, MediaManifestDigest: request.MediaManifestDigest, ThemeID: release.Theme.ID, LayoutVersion: 1}
	if isStatic {
		seal.TreeDigest = pkg.Identity.TreeDigest
		seal.ArtifactKind = staticpackage.Kind
		seal.StaticSPAFallback = pkg.SPAFallback
	}
	if err := e.writeRecord(filepath.Join(stage, "seal.json"), seal); err != nil {
		return err
	}
	if publicationmedia.FreezeTree(filepath.Join(stage, "site")) != nil || (!isStatic && publicationmedia.FreezeTree(filepath.Join(stage, "media")) != nil) {
		return ErrPermission
	}
	if err := os.Chmod(stage, 0750); err != nil {
		return ErrPermission
	}
	if _, err := os.Lstat(destination); err == nil {
		return ErrConflict
	} else if !os.IsNotExist(err) {
		return ErrPermission
	}
	if os.Rename(stage, destination) != nil {
		return ErrUnavailable
	}
	dir, err := os.Open(parent)
	if err != nil {
		return ErrUnavailable
	}
	defer dir.Close()
	if dir.Sync() != nil {
		return ErrUnavailable
	}
	return nil
}

func (e *Engine) installPublishedMedia(ctx context.Context, stage string, manifest publicationmedia.Manifest) error {
	// Production previews reserve each complete URL prefix for frozen media.
	// Replace these subtrees rather than merging artifact-only files back in.
	for _, relative := range publicationmedia.Paths {
		published := relative
		if strings.HasPrefix(relative, "albums/") {
			published = "media/" + relative
		}
		source := filepath.Join(stage, "media", filepath.FromSlash(relative))
		target := filepath.Join(stage, "site", filepath.FromSlash(published))
		if err := publicationmedia.Remove(target); err != nil {
			return ErrPermission
		}
		if err := os.MkdirAll(filepath.Dir(target), 0700); err != nil {
			return ErrUnsupported
		}
		if err := publicationmedia.CopyTree(ctx, source, target, e.ownerUID); err != nil {
			return ErrPermission
		}
	}
	for _, file := range manifest.Files {
		published := file.Path
		if strings.HasPrefix(published, "albums/") {
			published = "media/" + published
		}
		data, err := os.ReadFile(filepath.Join(stage, "site", filepath.FromSlash(published)))
		if err != nil || int64(len(data)) != file.Size || Digest(data) != file.SHA256 {
			return ErrConflict
		}
	}
	return nil
}
