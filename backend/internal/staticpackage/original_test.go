package staticpackage

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCaddyOriginalPreservesPublicFileIdentity(t *testing.T) {
	base, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	source := filepath.Join(base, "www")
	if err := os.MkdirAll(filepath.Join(source, "assets"), 0755); err != nil {
		t.Fatal(err)
	}
	for name, body := range map[string]string{"index.html": "site", "assets/x.css": "html{}"} {
		if err := os.WriteFile(filepath.Join(source, name), []byte(body), 0644); err != nil {
			t.Fatal(err)
		}
	}
	dst := filepath.Join(base, "copy")
	copy, err := SnapshotOriginal(t.Context(), source, dst)
	if err != nil {
		t.Fatal(err)
	}
	identity, err := Inspect(t.Context(), dst, false)
	if err != nil || identity != copy {
		t.Fatal(copy, identity, err)
	}
	if err := os.Symlink("index.html", filepath.Join(source, "link")); err != nil {
		t.Fatal(err)
	}
	if _, err = SnapshotOriginal(t.Context(), source, ""); err == nil {
		t.Fatal("accepted symbolic link")
	}
}
