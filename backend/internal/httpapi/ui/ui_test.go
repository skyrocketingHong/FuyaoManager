package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/ui/amapproxy"
)

func TestAMapPermissionsAreLimitedToTheSandboxedDocument(t *testing.T) {
	root := t.TempDir()
	frameFile := filepath.Join(root, amapproxy.FramePath)
	if err := os.MkdirAll(filepath.Dir(frameFile), 0755); err != nil {
		t.Fatal(err)
	}
	for file, body := range map[string]string{
		filepath.Join(root, "index.html"): "<html>console</html>",
		frameFile:                         "<html>map frame</html>",
	} {
		if err := os.WriteFile(file, []byte(body), 0644); err != nil {
			t.Fatal(err)
		}
	}
	handler := Handler(http.NotFoundHandler(), root)
	console := httptest.NewRecorder()
	handler.ServeHTTP(console, httptest.NewRequest(http.MethodGet, "/content/footprints", nil))
	consoleCSP := console.Header().Get("Content-Security-Policy")
	if console.Code != http.StatusOK || !strings.Contains(consoleCSP, "media-src 'self' blob:;") || strings.Contains(consoleCSP, "unsafe-eval") ||
		strings.Contains(consoleCSP, "amap.com") || !strings.Contains(consoleCSP, "connect-src 'self';") {
		t.Fatalf("unexpected console response: %d %q", console.Code, consoleCSP)
	}

	frame := httptest.NewRecorder()
	handler.ServeHTTP(frame, httptest.NewRequest(http.MethodGet, amapproxy.FramePath, nil))
	frameCSP := frame.Header().Get("Content-Security-Policy")
	if frame.Code != http.StatusOK || frame.Body.String() != "<html>map frame</html>" ||
		!strings.Contains(frameCSP, "sandbox allow-scripts; frame-ancestors 'self';") ||
		strings.Contains(frameCSP, "allow-same-origin") || !strings.Contains(frameCSP, "'unsafe-eval'") ||
		!strings.Contains(frameCSP, "https://jsapi.amap.com/web/init ") ||
		frame.Header().Get("Referrer-Policy") != "strict-origin-when-cross-origin" ||
		frame.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("unexpected frame response: %d %v", frame.Code, frame.Header())
	}
	// get_tile resolves to signed PBF URLs on five data hosts.
	_, connect, ok := strings.Cut(frameCSP, "connect-src ")
	if !ok {
		t.Fatal("missing connect-src")
	}
	connect, _, _ = strings.Cut(connect, ";")
	sources := strings.Fields(connect)
	for shard := 1; shard <= 5; shard++ {
		host := fmt.Sprintf("https://jsapi-data%d.amap.com", shard)
		if !slices.Contains(sources, host+"/tile/") || strings.Count(frameCSP, host) != 1 {
			t.Errorf("expected only the map tile directory for shard %d", shard)
		}
	}
	if slices.Contains(sources, "https://*.amap.com") {
		t.Error("map data connections must be limited to their specific hosts")
	}

}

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
