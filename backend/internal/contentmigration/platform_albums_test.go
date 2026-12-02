package contentmigration

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
)

func albumMigrationStore(t *testing.T, scope uuid.UUID, files map[string]string) *content.Store {
	t.Helper()
	store, err := content.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(store.ContentRoot(scope), 0750); err != nil {
		t.Fatal(err)
	}
	for path, data := range files {
		if _, err := store.WriteFile(scope, content.RootContent, "albums/"+path, []byte(data)); err != nil {
			t.Fatal(err)
		}
	}
	return store
}

func TestMergePlatformAlbumsPreservesOrderIdentitiesAndIndexExtensions(t *testing.T) {
	site := uuid.New()
	const shared = `{"filename":"a","path":"a.jpg","model":"A","make":"Fuji","extra":{"n":9007199254740993}}`
	const added = `{"filename":"b","path":"b.jpg","model":"B","make":"Fuji","variants":[{"path":"b.webp","width":400,"height":300}]}`
	staged := albumMigrationStore(t, content.PlatformScopeID, map[string]string{
		"metadata/index.json": `{"years":[2025],"devices":[{"make":"Fuji","models":["A"],"vendorCode":7}],"schemaVersion":1}`,
		"metadata/2025.json":  `{"year":2025,"photos":[` + shared + `],"cover":"a","title":"Travel"}`,
		"photos/a.jpg":        "same original",
	})
	local := albumMigrationStore(t, site, map[string]string{
		"metadata/index.json": `{"years":[2026,2025],"devices":[{"make":"Fuji","models":["B"]}],"schemaVersion":1,"custom":"kept"}`,
		"metadata/2025.json":  `{"year":2025,"photos":[` + added + `,` + shared + `],"note":"kept"}`,
		"metadata/2026.json":  `{"year":2026,"photos":[]}`,
		"photos/a.jpg":        "same original", "photos/b.jpg": "new original", "photos/detached.jpg": "detached",
		"thumbnails/b.webp": "derivative",
	})
	platformIDs, err := staged.AlbumPhotoIdentities(content.PlatformScopeID, "2025")
	if err != nil {
		t.Fatal(err)
	}
	siteIDs, err := local.AlbumPhotoIdentities(site, "2025")
	if err != nil {
		t.Fatal(err)
	}
	if err := mergePlatformAlbums(t.Context(), local, staged, site); err != nil {
		t.Fatal(err)
	}
	result, _, err := staged.GetAlbumYear(content.PlatformScopeID, "2025")
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Photos) != 2 || result.Photos[0].UUID != platformIDs["a.jpg"] || result.Photos[1].UUID != siteIDs["b.jpg"] || result.Cover != "a" || result.Title != "Travel" {
		t.Fatalf("changed identities, cover, title or order: %+v", result)
	}
	read := func(path string) []byte {
		t.Helper()
		data, _, err := staged.ReadFile(content.PlatformScopeID, content.RootContent, "albums/"+path)
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	year, index := read("metadata/2025.json"), read("metadata/index.json")
	if !bytes.Contains(year, []byte("9007199254740993")) || !bytes.Contains(year, []byte(`"note": "kept"`)) {
		t.Fatal(string(year))
	}
	for _, key := range []string{`"vendorCode": 7`, `"custom": "kept"`, `"totalPhotos": 2`, `"B"`, `"A"`, "2026", "2025"} {
		if !bytes.Contains(index, []byte(key)) {
			t.Fatal(string(index))
		}
	}
	if string(read("photos/detached.jpg")) != "detached" || string(read("thumbnails/b.webp")) != "derivative" {
		t.Fatal("media missing")
	}
	if err := mergePlatformAlbums(t.Context(), local, staged, site); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(year, read("metadata/2025.json")) || !bytes.Equal(index, read("metadata/index.json")) {
		t.Fatal("retry changed an already merged album")
	}
}

func TestMergePlatformAlbumsRejectsConflictsAndDanglingReferences(t *testing.T) {
	for _, tc := range []struct{ name, files, localPhoto, localIndex string }{
		{"different image bytes", "different", `{"filename":"a","path":"a.jpg"}`, `{"years":[2025]}`},
		{"different metadata", "same", `{"filename":"a","path":"a.jpg","title":"Local"}`, `{"years":[2025]}`},
		{"missing year", "same", `{"filename":"a","path":"a.jpg"}`, `{"years":[2024]}`},
		{"missing derivative", "same", `{"filename":"a","path":"a.jpg","variants":[{"path":"missing.webp"}]}`, `{"years":[2025]}`},
		{"invalid media path", "same", `{"filename":"a","path":"../secret"}`, `{"years":[2025]}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			site := uuid.New()
			staged := albumMigrationStore(t, content.PlatformScopeID, map[string]string{
				"metadata/2025.json": `{"year":2025,"photos":[{"filename":"a","path":"a.jpg","title":"Platform"}]}`, "photos/a.jpg": "same",
			})
			local := albumMigrationStore(t, site, map[string]string{
				"metadata/2025.json": `{"year":2025,"photos":[` + tc.localPhoto + `]}`, "photos/a.jpg": tc.files, "metadata/index.json": tc.localIndex,
			})
			if err := mergePlatformAlbums(t.Context(), local, staged, site); err == nil {
				t.Fatal("invalid transfer accepted")
			}
		})
	}
	t.Run("linked metadata", func(t *testing.T) {
		id := uuid.New()
		staged := albumMigrationStore(t, content.PlatformScopeID, nil)
		local := albumMigrationStore(t, id, map[string]string{"metadata/index.json": "{}"})
		if err := os.Symlink(t.TempDir(), filepath.Join(local.ContentRoot(id), "albums", "metadata", "extra")); err != nil {
			t.Fatal(err)
		}
		if err := mergePlatformAlbums(t.Context(), local, staged, id); err == nil {
			t.Fatal("linked metadata accepted")
		}
	})
}
