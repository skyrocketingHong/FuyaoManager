package contentmigration

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
)

var albumYearName = regexp.MustCompile(`^([0-9]{4})\.json$`)

type albumFields = map[string]any

type albumTransferYear struct {
	fields albumFields
	photos []albumFields
}

type albumTransferPhoto struct {
	year, filename, id string
	fields             albumFields
}

type albumTransfer struct {
	index     albumFields
	generated string
	years     map[string]*albumTransferYear
	devices   map[string]albumFields
	models    map[string]map[string]bool
	byPath    map[string]albumTransferPhoto
	filenames map[string]string
	overrides map[string]string
	assets    map[string]bool
}

// mergePlatformAlbums only writes to the private stage. Local scope files and
// identifiers remain available for a retry if any site fails verification.
func mergePlatformAlbums(ctx context.Context, local, staged *content.Store, site uuid.UUID) error {
	merged := albumTransfer{
		index: albumFields{}, years: map[string]*albumTransferYear{}, devices: map[string]albumFields{},
		models: map[string]map[string]bool{}, byPath: map[string]albumTransferPhoto{},
		filenames: map[string]string{}, overrides: map[string]string{}, assets: map[string]bool{},
	}
	from := filepath.Join(local.ContentRoot(site), "albums")
	to := filepath.Join(staged.ContentRoot(content.PlatformScopeID), "albums")
	if _, err := os.Lstat(from); errors.Is(err, fs.ErrNotExist) {
		return nil
	} else if err != nil {
		return err
	}
	if err := merged.collect(ctx, staged, content.PlatformScopeID, ""); err != nil {
		return fmt.Errorf("platform albums: %w", err)
	}
	if err := merged.collect(ctx, local, site, to); err != nil {
		return fmt.Errorf("site %s albums: %w", site, err)
	}
	if len(merged.assets) > 0 {
		archive, err := os.OpenRoot(to)
		if err != nil {
			return err
		}
		defer archive.Close()
		for path := range merged.assets {
			if err := ctx.Err(); err != nil {
				return err
			}
			info, err := archive.Stat(path)
			if err != nil {
				return fmt.Errorf("album metadata references %q: %w", path, err)
			}
			if !info.Mode().IsRegular() {
				return fmt.Errorf("invalid album asset %q", path)
			}
		}
	}
	return merged.write(staged)
}

func (m *albumTransfer) collect(ctx context.Context, store *content.Store, scope uuid.UUID, dest string) error {
	root := filepath.Join(store.ContentRoot(scope), "albums")
	entries, err := regularAlbumEntries(root)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		if err := ctx.Err(); err != nil {
			return err
		}
		switch entry.Name() {
		case "metadata":
			if !entry.IsDir() {
				return ErrUnsafePath
			}
		case filepath.Base(content.AlbumIdentityFile):
			if entry.IsDir() {
				return ErrUnsafePath
			}
			data, _, err := store.ReadFile(scope, content.RootContent, content.AlbumIdentityFile)
			if err != nil {
				return err
			}
			var overrides map[string]string
			if err := json.Unmarshal(data, &overrides); err != nil || overrides == nil {
				return fmt.Errorf("invalid photo identity map")
			}
			for path, id := range overrides {
				parsed, err := uuid.Parse(id)
				if !validAlbumPath(path) || err != nil || parsed == uuid.Nil || parsed.String() != id {
					return fmt.Errorf("invalid photo identity for %q", path)
				}
				if existing := m.overrides[path]; existing != "" && existing != id {
					return fmt.Errorf("conflicting photo identity at %q", path)
				}
				if existing, ok := m.byPath[path]; !ok || existing.id == id {
					m.overrides[path] = id
				}
			}
		default:
			if dest != "" {
				if err := mergeTransferTree(ctx, filepath.Join(root, entry.Name()), filepath.Join(dest, entry.Name())); err != nil {
					return err
				}
			}
		}
	}
	metadata := filepath.Join(root, "metadata")
	files, err := regularAlbumEntries(metadata)
	if err != nil {
		return err
	}
	available := map[string]bool{}
	for _, file := range files {
		name := file.Name()
		if err := ctx.Err(); err != nil {
			return err
		}
		if year := albumYearName.FindStringSubmatch(name); year != nil {
			if file.IsDir() {
				return ErrUnsafePath
			}
			available[year[1]] = true
			if err := m.year(store, scope, year[1]); err != nil {
				return fmt.Errorf("%s: %w", name, err)
			}
		} else if name != "index.json" && dest != "" {
			if err := mergeTransferTree(ctx, filepath.Join(metadata, name), filepath.Join(dest, "metadata", name)); err != nil {
				return err
			}
		}
	}
	index, err := readAlbumFields(store, scope, "index.json")
	if errors.Is(err, content.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	return m.mergeIndex(index, available)
}

func regularAlbumEntries(dir string) ([]os.DirEntry, error) {
	info, err := os.Lstat(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if !info.IsDir() {
		return nil, ErrUnsafePath
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	for _, entry := range entries {
		if !entry.IsDir() && !entry.Type().IsRegular() {
			return nil, ErrUnsafePath
		}
	}
	return entries, nil
}

func readAlbumFields(store *content.Store, scope uuid.UUID, name string) (albumFields, error) {
	data, _, err := store.ReadFile(scope, content.RootContent, "albums/metadata/"+name)
	if err != nil {
		return nil, err
	}
	var fields albumFields
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber() // Preserve large integers in importer and future fields.
	if !json.Valid(data) || decoder.Decode(&fields) != nil || fields == nil {
		return nil, fmt.Errorf("invalid album metadata in %s", name)
	}
	return fields, nil
}

func mergeAlbumFields(dest, incoming albumFields) error {
	for key, value := range incoming {
		if existing, ok := dest[key]; ok && !reflect.DeepEqual(existing, value) {
			return fmt.Errorf("conflicting album field %q", key)
		}
		dest[key] = value
	}
	return nil
}

func validAlbumPath(name string) bool {
	return name != "." && fs.ValidPath(name) && !strings.ContainsAny(name, "\\\x00")
}

func (m *albumTransfer) year(store *content.Store, scope uuid.UUID, year string) error {
	fields, err := readAlbumFields(store, scope, year+".json")
	if err != nil {
		return err
	}
	typed, _, err := store.GetAlbumYear(scope, year)
	if err != nil {
		return err
	}
	photos, ok := fields["photos"].([]any)
	if !ok || len(photos) != len(typed.Photos) || typed.Year != mustYear(year) {
		return fmt.Errorf("invalid year or photo list")
	}
	delete(fields, "photos")
	group := m.years[year]
	if group == nil {
		group = &albumTransferYear{fields: albumFields{}, photos: []albumFields{}}
		m.years[year] = group
	}
	if err := mergeAlbumFields(group.fields, fields); err != nil {
		return err
	}
	seen := map[string]bool{}
	for i, photo := range typed.Photos {
		raw, ok := photos[i].(map[string]any)
		if !ok || !validAlbumPath(photo.Path) || !validAlbumPath(photo.Filename) || strings.Contains(photo.Filename, "/") || seen[photo.Filename] {
			return fmt.Errorf("invalid or duplicate photo %q", photo.Filename)
		}
		seen[photo.Filename] = true
		if existing := m.filenames[photo.Filename]; existing != "" && existing != photo.Path {
			return fmt.Errorf("photo filename %q identifies two originals", photo.Filename)
		}
		m.filenames[photo.Filename] = photo.Path
		m.assets["photos/"+photo.Path] = true
		for _, variant := range photo.Variants {
			if !validAlbumPath(variant.Path) {
				return fmt.Errorf("invalid photo variant in %q", photo.Filename)
			}
			m.assets["thumbnails/"+variant.Path] = true
		}
		if existing, ok := m.byPath[photo.Path]; ok {
			if existing.year != year || existing.filename != photo.Filename {
				return fmt.Errorf("an original appears in multiple records at %q", photo.Path)
			}
			if err := mergeAlbumFields(existing.fields, raw); err != nil {
				return fmt.Errorf("%s: %w", photo.Filename, err)
			}
		} else {
			if id := m.overrides[photo.Path]; id != "" && id != photo.UUID {
				return fmt.Errorf("conflicting photo identity at %q", photo.Path)
			}
			m.byPath[photo.Path] = albumTransferPhoto{year, photo.Filename, photo.UUID, raw}
			group.photos = append(group.photos, raw)
			if scope != content.PlatformScopeID {
				m.overrides[photo.Path] = photo.UUID
			}
		}
		if photo.Make != "" {
			m.device(photo.Make)
			if photo.Model != "" {
				m.models[photo.Make][photo.Model] = true
			}
		}
	}
	if typed.Cover != "" && !seen[typed.Cover] {
		return fmt.Errorf("cover %q is missing from the year", typed.Cover)
	}
	return nil
}

func mustYear(year string) int {
	// Callers only pass filenames already matched by albumYearName.
	n, _ := strconv.Atoi(year)
	return n
}

func (m *albumTransfer) device(make string) albumFields {
	if m.devices[make] == nil {
		m.devices[make] = albumFields{"make": make}
		m.models[make] = map[string]bool{}
	}
	return m.devices[make]
}

func (m *albumTransfer) mergeIndex(index albumFields, available map[string]bool) error {
	if values, ok := index["years"]; ok {
		years, ok := values.([]any)
		if !ok {
			return fmt.Errorf("invalid index years")
		}
		for _, entry := range years {
			year, ok := entry.(json.Number)
			if !ok || !available[year.String()] {
				return fmt.Errorf("missing year document for %v", entry)
			}
		}
	}
	if value, ok := index["generatedAt"]; ok {
		date, ok := value.(string)
		if !ok {
			return fmt.Errorf("invalid index date")
		}
		if date != "" {
			when, err := time.Parse(time.RFC3339Nano, date)
			if err != nil {
				return fmt.Errorf("invalid index date: %w", err)
			}
			current, _ := time.Parse(time.RFC3339Nano, m.generated)
			if when.After(current) {
				m.generated = date
			}
		}
	}
	if value, ok := index["devices"]; ok {
		devices, ok := value.([]any)
		if !ok {
			return fmt.Errorf("invalid index device list")
		}
		for _, entry := range devices {
			fields, ok := entry.(map[string]any)
			make, _ := fields["make"].(string)
			if !ok || make == "" {
				return fmt.Errorf("invalid index device")
			}
			device := m.device(make)
			models, ok := fields["models"].([]any)
			if !ok {
				return fmt.Errorf("invalid model list for %q", make)
			}
			for _, value := range models {
				model, ok := value.(string)
				if !ok {
					return fmt.Errorf("invalid model for %q", make)
				}
				m.models[make][model] = true
			}
			delete(fields, "models")
			if err := mergeAlbumFields(device, fields); err != nil {
				return err
			}
		}
	}
	for _, key := range []string{"years", "generatedAt", "devices", "totalPhotos"} {
		delete(index, key)
	}
	return mergeAlbumFields(m.index, index)
}

func (m *albumTransfer) write(store *content.Store) error {
	ids := map[string]string{}
	for path, row := range m.byPath {
		if other := ids[row.id]; other != "" && other != path {
			return fmt.Errorf("a photo identity refers to multiple originals")
		}
		ids[row.id] = path
	}
	for path, id := range m.overrides {
		if other := ids[id]; other != "" && other != path {
			return fmt.Errorf("a stored photo identity refers to multiple originals")
		}
		ids[id] = path
	}
	writeJSON := func(name string, value any) error {
		data, err := json.MarshalIndent(value, "", "  ")
		if err != nil {
			return err
		}
		_, err = store.WriteFile(content.PlatformScopeID, content.RootContent, name, append(data, '\n'))
		return err
	}
	years := slices.Sorted(maps.Keys(m.years))
	slices.Reverse(years)
	numbers := make([]int, 0, len(years))
	for _, year := range years {
		group := m.years[year]
		numbers = append(numbers, mustYear(year))
		group.fields["photos"] = group.photos
		if err := writeJSON("albums/metadata/"+year+".json", group.fields); err != nil {
			return err
		}
	}
	devices := make([]albumFields, 0, len(m.devices))
	for _, make := range slices.Sorted(maps.Keys(m.devices)) {
		device := m.devices[make]
		device["models"] = append([]string{}, slices.Sorted(maps.Keys(m.models[make]))...)
		devices = append(devices, device)
	}
	m.index["years"], m.index["totalPhotos"], m.index["devices"] = numbers, len(m.byPath), devices
	if m.index["schemaVersion"] == nil {
		m.index["schemaVersion"] = 1
	}
	if m.generated != "" {
		m.index["generatedAt"] = m.generated
	}
	if len(m.overrides) > 0 {
		if err := writeJSON(content.AlbumIdentityFile, m.overrides); err != nil {
			return err
		}
	}
	return writeJSON("albums/metadata/index.json", m.index)
}
