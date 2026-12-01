package ui

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestConsoleAssetsFallBackToThePreviousConsole(t *testing.T) {
	root := t.TempDir()
	console := filepath.Join(root, "ui")
	newer := filepath.Join(root, "releases", "newer", "frontend", "dist")
	older := filepath.Join(root, "releases", "older", "frontend", "dist")
	for dir, asset := range map[string]string{newer: "new.js", older: "old.js"} {
		if err := os.MkdirAll(dir, 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<html>"+asset+"</html>"), 0644); err != nil {
			t.Fatal(err)
		}
		if err := os.MkdirAll(filepath.Join(dir, "assets"), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "assets", asset), []byte(asset), 0644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.MkdirAll(console, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(newer, filepath.Join(console, "current")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(older, filepath.Join(console, "previous")); err != nil {
		t.Fatal(err)
	}
	api := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatalf("a console path reached the API: %s", r.URL.Path)
	})
	handler := Handler(api, filepath.Join(console, "current"))
	for path, want := range map[string]string{
		"/":              "<html>new.js</html>",
		"/assets/new.js": "new.js",
		// A tab opened before the console update still gets its hashed assets.
		"/assets/old.js": "old.js",
		// Unknown paths keep the SPA fallback; other paths never reach the previous console.
		"/assets/missing.js": "<html>new.js</html>",
		"/settings":          "<html>new.js</html>",
	} {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		if recorder.Code != http.StatusOK || recorder.Body.String() != want {
			t.Fatalf("GET %s: status=%d body=%q want %q", path, recorder.Code, recorder.Body.String(), want)
		}
	}
}
