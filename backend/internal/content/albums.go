package content

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
)

// AlbumIndex mirrors the theme's albums/metadata/index.json. Years are the
// generator's numeric years (2026, not "2026").
type AlbumIndex struct {
	SchemaVersion int    `json:"schemaVersion"`
	GeneratedAt   string `json:"generatedAt"`
	TotalPhotos   int    `json:"totalPhotos"`
	Years         []int  `json:"years"`
	Devices       []any  `json:"devices"`
}

// AlbumCoordinates is a photo's position as its camera recorded it. The
// coordinate system is named by the photo's CoordType (the indexer stores
// WGS-84); consumers convert for the map they draw on.
type AlbumCoordinates struct {
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
}

// AlbumPhoto is one entry of a year metadata file. Only title, description,
// alt, and ordering are editable through the API; the importer owns the
// identity, variant and EXIF fields. The EXIF fields mirror what the theme's
// album indexer reads from the original with exifr; each is absent when the
// photo carries no such tag.
type AlbumPhoto struct {
	Publication  string          `json:"publication,omitempty"`
	Location     string          `json:"location,omitempty"`
	ColorSpace   any             `json:"colorSpace,omitempty"`
	ColorProfile string          `json:"colorProfile,omitempty"`
	UUID         string          `json:"uuid,omitempty"`
	Filename     string          `json:"filename"`
	Path         string          `json:"path"`
	Date         string          `json:"date,omitempty"`
	GPS          json.RawMessage `json:"gps,omitempty"`
	CoordType    string          `json:"coordType,omitempty"`
	Make         string          `json:"make,omitempty"`
	Model        string          `json:"model,omitempty"`
	LensModel    string          `json:"lensModel,omitempty"`
	Width        int             `json:"width,omitempty"`
	Height       int             `json:"height,omitempty"`
	Variants     []AlbumVariant  `json:"variants,omitempty"`
	Title        string          `json:"title,omitempty"`
	Description  string          `json:"description,omitempty"`
	Alt          string          `json:"alt,omitempty"`
	// Camera settings at capture.
	FocalLength          *float64        `json:"focalLength,omitempty"`
	FocalLengthIn35mm    int             `json:"focalLengthIn35mm,omitempty"`
	Aperture             *float64        `json:"aperture,omitempty"`
	ExposureTime         *float64        `json:"exposureTime,omitempty"`
	ExposureCompensation *float64        `json:"exposureCompensation,omitempty"`
	ISO                  int             `json:"iso,omitempty"`
	ExposureProgram      int             `json:"exposureProgram,omitempty"`
	MeteringMode         int             `json:"meteringMode,omitempty"`
	Flash                int             `json:"flash,omitempty"`
	WhiteBalance         int             `json:"whiteBalance,omitempty"`
	Altitude             *float64        `json:"altitude,omitempty"`
	Extra                json.RawMessage `json:"-"`
}

// MatchesKey accepts a platform UUID and the original filename used by older clients.
func (p AlbumPhoto) MatchesKey(key string) bool {
	return key != "" && (p.UUID == key || p.Filename == key)
}

// Coordinates returns the photo's recorded position, or false when the
// photo has none or the stored value is not a latitude/longitude pair.
func (p AlbumPhoto) Coordinates() (AlbumCoordinates, bool) {
	if len(p.GPS) == 0 {
		return AlbumCoordinates{}, false
	}
	var c AlbumCoordinates
	if err := json.Unmarshal(p.GPS, &c); err != nil {
		return AlbumCoordinates{}, false
	}
	return c, c.Latitude >= -90 && c.Latitude <= 90 && c.Longitude >= -180 && c.Longitude <= 180
}

// AlbumVariant is one rendered thumbnail.
type AlbumVariant struct {
	Path   string `json:"path"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Type   string `json:"type"`
}

// AlbumYear is one year metadata document. Title and Cover are managed
// (human) fields preserved across indexer regeneration; photos carry the
// importer-owned identity plus per-photo managed fields.
type AlbumYear struct {
	Year   int          `json:"year"`
	Title  string       `json:"title,omitempty"`
	Cover  string       `json:"cover,omitempty"`
	Photos []AlbumPhoto `json:"photos"`
	raw    []byte
}

var (
	yearPattern     = regexp.MustCompile(`^\d{4}$`)
	photoPathRegexp = regexp.MustCompile(`^\d{4}/\d{2}/\d{2}/[A-Za-z0-9_-]+\.(jpeg|jpg|png|webp)$`)
	allowedImageExt = map[string]bool{".jpeg": true, ".jpg": true, ".png": true, ".webp": true}
)

// maxUploadBytes bounds one uploaded original.
const maxUploadBytes = 40 << 20 // 40 MiB

// MaxUploadBytes exposes the upload limit to the API layer.
func MaxUploadBytes() int64 { return maxUploadBytes }

// ErrTooLarge marks oversized uploads.
var ErrTooLarge = errors.New("upload exceeds the size limit")

// GetAlbumIndex reads metadata/index.json (an absent file yields an empty
// index — sites start without photos).
func (s *Store) GetAlbumIndex(siteID uuid.UUID) (AlbumIndex, string, error) {
	data, digest, err := s.ReadFile(siteID, RootContent, "albums/metadata/index.json")
	if errors.Is(err, ErrNotFound) {
		return AlbumIndex{SchemaVersion: 1, Years: []int{}, Devices: []any{}}, Digest(nil), nil
	}
	if err != nil {
		return AlbumIndex{}, "", err
	}
	var index AlbumIndex
	if err := json.Unmarshal(data, &index); err != nil {
		return AlbumIndex{}, "", fmt.Errorf("index.json is not valid JSON: %w", err)
	}
	return index, digest, nil
}

// GetAlbumYear reads one year document plus its digest.
func (s *Store) GetAlbumYear(siteID uuid.UUID, year string) (AlbumYear, string, error) {
	if !yearPattern.MatchString(year) {
		return AlbumYear{}, "", ErrInvalidPath
	}
	data, digest, err := s.ReadFile(siteID, RootContent, "albums/metadata/"+year+".json")
	if err != nil {
		return AlbumYear{}, "", err
	}
	var doc AlbumYear
	if err := json.Unmarshal(data, &doc); err != nil {
		return AlbumYear{}, "", fmt.Errorf("year metadata is not valid JSON: %w", err)
	}
	if err := s.assignPhotoIdentities(siteID, doc.Photos); err != nil {
		return AlbumYear{}, "", err
	}
	doc.raw = data
	return doc, digest, nil
}

// ReadAlbumThumbnail serves generated derivatives from the album's own tree.
func (s *Store) ReadAlbumThumbnail(siteID uuid.UUID, name string) ([]byte, string, error) {
	// ASVS 5.3.2: confine the requested name to the thumbnails tree.
	if !fs.ValidPath(name) || strings.ContainsAny(name, "\\\x00") || !allowedImageExt[strings.ToLower(path.Ext(name))] {
		return nil, "", ErrInvalidPath
	}
	const thumbnails = "albums/thumbnails"
	root, err := os.OpenRoot(s.ContentRoot(siteID))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, "", ErrNotFound
	}
	if err != nil {
		return nil, "", err
	}
	defer root.Close()
	for _, folder := range []string{"albums", thumbnails} {
		info, err := root.Lstat(folder)
		if errors.Is(err, fs.ErrNotExist) {
			return nil, "", ErrNotFound
		}
		if err != nil {
			return nil, "", err
		}
		if !info.IsDir() {
			return nil, "", ErrInvalidPath
		}
	}
	media, err := root.OpenRoot(thumbnails)
	if err != nil {
		return nil, "", err
	}
	defer media.Close()

	// A thumbnail is normally well below this limit. Bound both its stat
	// size and the read in case the indexer replaces it concurrently.
	const maxThumbnailBytes = 12 << 20
	info, err := media.Stat(name)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, "", ErrNotFound
	}
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxThumbnailBytes {
		return nil, "", ErrNotFound
	}
	file, err := media.Open(name)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, "", ErrNotFound
	}
	if err != nil {
		return nil, "", err
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxThumbnailBytes+1))
	if err != nil {
		return nil, "", err
	}
	kind := http.DetectContentType(data)
	switch kind {
	case "image/jpeg", "image/png", "image/webp":
		if len(data) <= maxThumbnailBytes {
			return data, kind, nil
		}
	}
	return nil, "", ErrNotFound
}

// SaveAlbumYear applies an edit to one year document under If-Match
// semantics. Only title/description/alt and the photo order change; the
// caller supplies an edit callback receiving the parsed document. The
// compare-edit-write sequence runs inside the site's album-metadata lock,
// serializing against the Node indexer (which the media runner wraps in the
// same lock) and against concurrent editors.
func (s *Store) SaveAlbumYear(siteID uuid.UUID, year string, expectedDigest string, edit func(*AlbumYear) error) (AlbumYear, string, error) {
	if !yearPattern.MatchString(year) {
		return AlbumYear{}, "", ErrInvalidPath
	}
	var saved AlbumYear
	var newDigest string
	err := s.WithAlbumMetaLock(context.Background(), siteID, func() error {
		doc, digest2, err := s.saveAlbumYearLocked(siteID, year, expectedDigest, edit)
		saved, newDigest = doc, digest2
		return err
	})
	return saved, newDigest, err
}

// saveAlbumYearLocked implements SaveAlbumYear without taking the lock; the
// caller must already hold the album-metadata lock.
func (s *Store) saveAlbumYearLocked(siteID uuid.UUID, year string, expectedDigest string, edit func(*AlbumYear) error) (AlbumYear, string, error) {
	doc, digest, err := s.GetAlbumYear(siteID, year)
	if err != nil {
		return AlbumYear{}, "", err
	}
	if expectedDigest != "" && digest != expectedDigest {
		return AlbumYear{}, "", ErrConflict
	}
	if err := edit(&doc); err != nil {
		return AlbumYear{}, "", err
	}
	// Re-marshal through the raw entries so importer-owned fields survive
	// verbatim; entries pair by filename (never by index) so reordering and
	// deletion are both safe.
	var raw map[string]any
	if err := json.Unmarshal(doc.raw, &raw); err != nil {
		return AlbumYear{}, "", err
	}
	if raw == nil {
		raw = map[string]any{}
	}
	rawPhotos, _ := raw["photos"].([]any)
	byFilename := make(map[string]map[string]any, len(rawPhotos))
	for _, entryAny := range rawPhotos {
		entry, ok := entryAny.(map[string]any)
		if !ok {
			continue
		}
		if name, ok := entry["filename"].(string); ok {
			byFilename[name] = entry
		}
	}
	emitted := make([]map[string]any, 0, len(doc.Photos))
	for _, photo := range doc.Photos {
		entry, ok := byFilename[photo.Filename]
		if !ok {
			return AlbumYear{}, "", fmt.Errorf("photo %q is not in the stored metadata", photo.Filename)
		}
		setStr(entry, "title", photo.Title)
		setStr(entry, "description", photo.Description)
		setStr(entry, "alt", photo.Alt)
		setStr(entry, "publication", photo.Publication)
		setStr(entry, "location", photo.Location)
		emitted = append(emitted, entry)
	}
	raw["photos"] = emitted
	// Year-level managed fields ride along at the document root.
	setStr(raw, "title", doc.Title)
	setStr(raw, "cover", doc.Cover)
	out, err := json.MarshalIndent(raw, "", "  ")
	if err != nil {
		return AlbumYear{}, "", err
	}
	out = append(out, '\n')
	newDigest, err := s.WriteFile(siteID, RootContent, "albums/metadata/"+year+".json", out)
	if err != nil {
		return AlbumYear{}, "", err
	}
	// Parse the bytes this call wrote (inside the lock) so the response
	// describes this save, never a concurrent writer's content.
	saved, _, err := s.GetAlbumYear(siteID, year)
	if err != nil {
		return AlbumYear{}, "", err
	}
	return saved, newDigest, nil
}

func setStr(entry map[string]any, key, value string) {
	if value == "" {
		delete(entry, key)
		return
	}
	entry[key] = value
}

// StoreUpload validates and stores one uploaded original into the site's
// photos tree (server-controlled path yyyy/mm/dd/<id><ext>) and returns the
// relative path. The content type is sniffed from the bytes, never trusted
// from the client.
func (s *Store) StoreUpload(siteID uuid.UUID, reader io.Reader, sizeHint int64) (string, error) {
	data, ext, err := readUpload(reader, sizeHint)
	if err != nil {
		return "", err
	}
	rel := newUploadPath(ext)
	if _, err := s.WriteFile(siteID, RootContent, "albums/photos/"+rel, data); err != nil {
		return "", err
	}
	return rel, nil
}

func readUpload(reader io.Reader, sizeHint int64) ([]byte, string, error) {
	if sizeHint > maxUploadBytes {
		return nil, "", ErrTooLarge
	}
	limited := io.LimitReader(reader, maxUploadBytes+1)
	data, err := io.ReadAll(limited)
	if err != nil {
		return nil, "", err
	}
	if len(data) > maxUploadBytes {
		return nil, "", ErrTooLarge
	}
	if len(data) == 0 {
		return nil, "", fieldError("file", "empty upload")
	}
	contentType := http.DetectContentType(data[:min(512, len(data))])
	var ext string
	switch {
	case strings.HasPrefix(contentType, "image/jpeg"):
		ext = ".jpeg"
	case strings.HasPrefix(contentType, "image/png"):
		ext = ".png"
	case strings.HasPrefix(contentType, "image/webp"):
		ext = ".webp"
	case strings.HasPrefix(contentType, "image/gif"):
		ext = ".gif"
	default:
		return nil, "", fieldError("file", "JPEG, PNG or WebP required")
	}
	if ext == ".gif" && !allowedImageExt[ext] {
		return nil, "", fieldError("file", "JPEG, PNG or WebP required")
	}
	return data, ext, nil
}

func newUploadPath(ext string) string {
	now := time.Now().UTC()
	return fmt.Sprintf("%04d/%02d/%02d/fy_%s%s", now.Year(), int(now.Month()), now.Day(), randomHexName(10), ext)
}

func randomHexName(n int) string {
	const hexDigits = "0123456789abcdefghijklmnopqrstuvwxyz"
	buf := randomBytes(n)
	out := make([]byte, n)
	for i, b := range buf {
		out[i] = hexDigits[int(b)%len(hexDigits)]
	}
	return string(out)
}

// DeleteAlbumPhoto removes one photo's original, its thumbnails, and its
// metadata entry. The caller passes the set of release metadata documents
// still referenced (live or rollback-able); a photo listed there is refused
// so frozen and rollback targets keep working media.
func (s *Store) DeleteAlbumPhoto(siteID uuid.UUID, year, filename string, releaseJSONs [][]byte, expectedDigest string) error {
	if !yearPattern.MatchString(year) || filename == "" || strings.Contains(filename, "/") {
		return ErrInvalidPath
	}
	return s.WithAlbumMetaLock(context.Background(), siteID, func() error {
		doc, digest, err := s.GetAlbumYear(siteID, year)
		if err != nil {
			return err
		}
		if expectedDigest != "" && digest != expectedDigest {
			return ErrConflict
		}
		var target *AlbumPhoto
		for i := range doc.Photos {
			if doc.Photos[i].MatchesKey(filename) {
				target = &doc.Photos[i]
				break
			}
		}
		if target == nil {
			return ErrNotFound
		}
		// Reference check: any live/superseded release metadata still listing
		// this photo's path blocks a hard delete.
		for _, raw := range releaseJSONs {
			if strings.Contains(string(raw), target.Path) {
				return &PhotoInUseError{Path: target.Path}
			}
		}
		// Remove files: original plus every variant thumbnail.
		_ = s.Remove(siteID, RootContent, "albums/photos/"+target.Path)
		for _, variant := range target.Variants {
			_ = s.Remove(siteID, RootContent, "albums/thumbnails/"+variant.Path)
		}
		// Remove the metadata entry through the locked raw edit.
		_, _, err = s.saveAlbumYearLocked(siteID, year, digest, func(edit *AlbumYear) error {
			kept := edit.Photos[:0]
			for _, photo := range edit.Photos {
				if !photo.MatchesKey(filename) {
					kept = append(kept, photo)
				}
			}
			edit.Photos = kept
			return nil
		})
		return err
	})
}

// PhotoInUseError marks a photo still referenced by frozen releases.
type PhotoInUseError struct{ Path string }

func (e *PhotoInUseError) Error() string {
	return "photo " + e.Path + " is still referenced by a live or rollback-able release"
}

// ReleaseMetadataForSite collects every album metadata document of one
// site's releases (live, superseded, or rollback-able) so photo deletion can
// prove nothing still references the file. The real frozen layout stores
// year documents at <release>/albums/<year>.json (the build snapshot's
// public tree); <release>/albums/metadata is also scanned for layouts that
// keep the source-side structure. Any unreadable release directory fails
// the scan: a deletion decision may never treat unknown references as "no
// references".
func ReleaseMetadataForSite(releasesRoot string, siteID uuid.UUID) ([][]byte, error) {
	siteDir := filepath.Join(releasesRoot, siteID.String())
	entries, err := os.ReadDir(siteDir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, fmt.Errorf("scan releases of site %s: %w", siteID, err)
	}
	var out [][]byte
	for _, entry := range entries {
		if !entry.IsDir() || strings.HasPrefix(entry.Name(), ".") {
			continue
		}
		releaseAlbums := filepath.Join(siteDir, entry.Name(), "albums")
		metaDirs := []string{releaseAlbums, filepath.Join(releaseAlbums, "metadata")}
		for _, metaDir := range metaDirs {
			files, err := os.ReadDir(metaDir)
			if err != nil {
				if os.IsNotExist(err) {
					continue
				}
				return nil, fmt.Errorf("scan release %s albums metadata: %w", entry.Name(), err)
			}
			for _, mf := range files {
				if mf.IsDir() || !strings.HasSuffix(mf.Name(), ".json") {
					continue
				}
				data, err := os.ReadFile(filepath.Join(metaDir, mf.Name()))
				if err != nil {
					return nil, fmt.Errorf("read release %s %s: %w", entry.Name(), mf.Name(), err)
				}
				out = append(out, data)
			}
		}
	}
	return out, nil
}

// DetachAlbumPhoto removes a photo's metadata entry only: the next build
// excludes it from public output, while the original and thumbnail files
// stay on disk for releases that still reference them. This is the
// "remove from future content" path; the hard DELETE additionally removes
// files and is blocked while any release still references them.
func (s *Store) DetachAlbumPhoto(siteID uuid.UUID, year, filename string, expectedDigest string) error {
	if !yearPattern.MatchString(year) || filename == "" || strings.Contains(filename, "/") {
		return ErrInvalidPath
	}
	return s.WithAlbumMetaLock(context.Background(), siteID, func() error {
		doc, digest, err := s.GetAlbumYear(siteID, year)
		if err != nil {
			return err
		}
		if expectedDigest != "" && digest != expectedDigest {
			return ErrConflict
		}
		found := false
		for _, photo := range doc.Photos {
			if photo.MatchesKey(filename) {
				found = true
				break
			}
		}
		if !found {
			return ErrNotFound
		}
		_, _, err = s.saveAlbumYearLocked(siteID, year, digest, func(edit *AlbumYear) error {
			kept := edit.Photos[:0]
			for _, photo := range edit.Photos {
				if !photo.MatchesKey(filename) {
					kept = append(kept, photo)
				}
			}
			edit.Photos = kept
			return nil
		})
		return err
	})
}

// Platform originals can be selected by several sites. Unknown release
// references fail closed rather than treating the library as an empty site.
func ReleaseMetadataForScope(root string, scopeID uuid.UUID, platform bool) ([][]byte, error) {
	if !platform {
		return ReleaseMetadataForSite(root, scopeID)
	}
	entries, err := os.ReadDir(root)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	out := [][]byte{}
	for _, entry := range entries {
		if strings.HasPrefix(entry.Name(), ".") {
			continue
		}
		if entry.Type()&os.ModeSymlink != 0 {
			return nil, ErrInvalidPath
		}
		if !entry.IsDir() {
			continue
		}
		id, err := uuid.Parse(entry.Name())
		if err != nil {
			return nil, ErrInvalidPath
		}
		data, err := ReleaseMetadataForSite(root, id)
		if err != nil {
			return nil, err
		}
		out = append(out, data...)
	}
	return out, nil
}
