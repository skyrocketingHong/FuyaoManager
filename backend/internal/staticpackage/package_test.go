package staticpackage

import (
	"archive/zip"
	"bytes"
	"context"
	"github.com/google/uuid"
	"os"
	"path/filepath"
	"testing"
)

func archive(t *testing.T, names ...string) []byte {
	t.Helper()
	var data bytes.Buffer
	w := zip.NewWriter(&data)
	for _, name := range names {
		h := &zip.FileHeader{Name: name, Method: zip.Deflate}
		if name == "link" {
			h.SetMode(os.ModeSymlink | 0777)
		}
		f, err := w.CreateHeader(h)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = f.Write([]byte("example")); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return data.Bytes()
}
func TestExtractsOnlyFinishedWebsite(t *testing.T) {
	for _, names := range [][]string{{"index.html", "images/photo.png"}, {"dist/index.html", "dist/images/photo.png"}} {
		data := archive(t, names...)
		dir := t.TempDir()
		id, err := Extract(context.Background(), bytes.NewReader(data), int64(len(data)), dir)
		if err != nil || id.FileCount != 2 || len(id.TreeDigest) != 64 {
			t.Fatal(id, err)
		}
		if _, err = os.Stat(filepath.Join(dir, "images", "photo.png")); err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(filepath.Join(dir, "release.json"), []byte("sealed metadata"), 0644); err != nil {
			t.Fatal(err)
		}
		check, err := Inspect(t.Context(), dir, true)
		if err != nil || check != id {
			t.Fatal(check, err)
		}
	}
	for _, names := range [][]string{{"assets/main.js"}, {"index.html", "../outside"}, {"index.html", "link"}, {"index.html", "release.json"}, {"index.html", ".env"}, {"index.html", "Foo", "foo"}, {"dist/index.html", "elsewhere.js"}} {
		t.Run(names[len(names)-1], func(t *testing.T) {
			data := archive(t, names...)
			if _, err := Extract(t.Context(), bytes.NewReader(data), int64(len(data)), t.TempDir()); err == nil {
				t.Fatal("accepted", names)
			}
		})
	}
}

func TestRecoverOnlyAbandonedUploadDirectories(t *testing.T) {
	root := t.TempDir()
	id := uuid.New()
	upload, err := BeginUpload(root, id)
	if err != nil {
		t.Fatal(err)
	}
	art := filepath.Join(upload.Dir, "index.html")
	if err = os.WriteFile(art, []byte("data"), 0400); err != nil {
		t.Fatal(err)
	}
	if err = RecoverUploads(root, func(uuid.UUID) (bool, error) { t.Fatal("locked upload inspected"); return false, nil }); err != nil {
		t.Fatal(err)
	}
	if err = upload.Close(); err != nil {
		t.Fatal(err)
	}
	if err = RecoverUploads(root, func(candidate uuid.UUID) (bool, error) {
		if candidate != id {
			t.Fatal(candidate)
		}
		return true, nil
	}); err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(art); err != nil {
		t.Fatal("committed artifact removed", err)
	}
	orphan, err := BeginUpload(root, uuid.New())
	if err != nil {
		t.Fatal(err)
	}
	if err = orphan.Close(); err != nil {
		t.Fatal(err)
	}
	if err = RecoverUploads(root, func(uuid.UUID) (bool, error) { return false, nil }); err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(orphan.Dir); !os.IsNotExist(err) {
		t.Fatal("orphan retained", err)
	}
}
