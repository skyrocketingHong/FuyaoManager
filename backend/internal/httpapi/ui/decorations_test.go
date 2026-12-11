package ui

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDecorationReleasesAreIndependentOfConsole(t *testing.T) {
	console, releases := t.TempDir(), t.TempDir()
	write := func(root, name, body string) {
		t.Helper()
		target := filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(target, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write(console, "index.html", "<html>unchanged console</html>")
	write(console, "secret/index.js", "private")
	write(releases, "versions/27.0.1/index.js", "export const earlier = true;")
	write(releases, "versions/27.0.2/index.js", "export const later = true;")
	write(releases, "versions/27.0.2/style.css", ".decoration {}")
	write(releases, "versions/27.0.1/packs/decoration.festivals/assets/winter-village.svg", "<svg/>")
	write(releases, "versions/27.0.1/packs/decoration.snow/assets/summer-pond.svg", "<svg/>")
	write(releases, "versions/27.0.2/packs/decoration.seasonal/assets/winter-village.svg", "<svg/>")
	write(releases, "versions/27.1.2/packs/decoration.seasonal/assets/winter-village.png", "\x89PNG\r\n\x1a\n")
	write(releases, "versions/27.1.2/packs/decoration.seasonal/assets/winter-village-base.png", "\x89PNG\r\n\x1a\n")
	write(releases, "versions/27.1.2/packs/decoration.seasonal/assets/winter-village-detail.png", "\x89PNG\r\n\x1a\n")
	write(releases, "versions/27.2.1/packs/decoration.seasonal/assets/season/winter/snowfall-top.png", "\x89PNG\r\n\x1a\n")
	write(releases, "versions/27.2.1/packs/decoration.seasonal/assets/festival/winter-village/winter-village.svg", "<svg/>")
	write(releases, "versions/27.2.1/packs/decoration.seasonal/assets/season/winter/extra/snowfall.png", "\x89PNG\r\n\x1a\n")
	write(releases, "versions/27.2.1/packs/decoration.seasonal/assets/Season/winter/snowfall-detail.png", "\x89PNG\r\n\x1a\n")
	write(releases, "versions/27.2.1/packs/decoration.seasonal/assets/season_x/winter/snowfall.png", "\x89PNG\r\n\x1a\n")
	write(releases, "outside.html", "private")
	if err := os.Symlink(filepath.Join(console, "secret"), filepath.Join(releases, "versions/27.0.2/runtime")); err != nil {
		t.Fatal(err)
	}
	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusTeapot) })
	handler := HandlerWithDecorations(api, console, releases, "preview.example")
	get := func(url string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, url, nil))
		return w
	}

	if w := get("/decorations/current.json"); w.Code != http.StatusNotFound {
		t.Fatalf("missing pointer returned %d", w.Code)
	}
	for _, version := range []string{"27.0.1", "27.0.2", "27.0.1"} {
		body := `{"contract":"fuyao.decorations.browser/v1","version":"` + version + `"}`
		write(releases, "next.json", body)
		if err := os.Rename(filepath.Join(releases, "next.json"), filepath.Join(releases, "current.json")); err != nil {
			t.Fatal(err)
		}
		w := get("/decorations/current.json")
		if w.Code != http.StatusOK || w.Body.String() != body || w.Header().Get("Cache-Control") != "no-store" ||
			w.Header().Get("Last-Modified") != "" || !strings.HasPrefix(w.Header().Get("Content-Type"), "application/json") {
			t.Fatalf("pointer %s returned %d, headers %v, body %s", version, w.Code, w.Header(), w.Body)
		}
	}
	for _, version := range []string{"27.0.1", "27.0.2"} {
		w := get("/decorations/versions/" + version + "/index.js")
		if w.Code != http.StatusOK || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/javascript") ||
			!strings.Contains(w.Header().Get("Cache-Control"), "immutable") {
			t.Fatalf("version %s returned %d, headers %v", version, w.Code, w.Header())
		}
	}
	if w := get("/decorations/versions/27.0.2/style.css"); !strings.HasPrefix(w.Header().Get("Content-Type"), "text/css") {
		t.Fatalf("style returned headers %v", w.Header())
	}
	for _, asset := range []string{
		"27.0.1/packs/decoration.festivals/assets/winter-village.svg",
		"27.0.1/packs/decoration.snow/assets/summer-pond.svg",
		"27.0.2/packs/decoration.seasonal/assets/winter-village.svg",
		"27.2.1/packs/decoration.seasonal/assets/festival/winter-village/winter-village.svg",
	} {
		w := get("/decorations/versions/" + asset)
		if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "image/svg+xml" ||
			!strings.Contains(w.Header().Get("Cache-Control"), "immutable") || !strings.Contains(w.Header().Get("Content-Security-Policy"), "sandbox") {
			t.Fatalf("asset %s returned %d, headers %v", asset, w.Code, w.Header())
		}
	}
	for _, asset := range []string{
		"27.1.2/packs/decoration.seasonal/assets/winter-village.png",
		"27.1.2/packs/decoration.seasonal/assets/winter-village-base.png",
		"27.1.2/packs/decoration.seasonal/assets/winter-village-detail.png",
		"27.2.1/packs/decoration.seasonal/assets/season/winter/snowfall-top.png",
	} {
		w := get("/decorations/versions/" + asset)
		if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "image/png" ||
			!strings.Contains(w.Header().Get("Cache-Control"), "immutable") {
			t.Fatalf("png asset %s returned %d, headers %v", asset, w.Code, w.Header())
		}
	}
	for _, url := range []string{"/decorations/", "/decorations/outside.html", "/decorations/%2e%2e/index.html",
		"/decorations/versions/27.0.2/runtime/index.js", "/decorations/versions/27.0.3/index.js",
		"/decorations/versions/27.2.1/packs/decoration.seasonal/assets/season/winter/extra/snowfall.png",
		"/decorations/versions/27.2.1/packs/decoration.seasonal/assets/Season/winter/snowfall-detail.png",
		"/decorations/versions/27.2.1/packs/decoration.seasonal/assets/season_x/winter/snowfall.png"} {
		w := get(url)
		if w.Code != http.StatusNotFound || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s returned %d, headers %v", url, w.Code, w.Header())
		}
	}
	if w := get("https://preview.example/decorations/current.json"); w.Code != http.StatusTeapot {
		t.Fatalf("preview request was not delegated: %d", w.Code)
	}
	if w := get("/appearance/decoration"); !strings.Contains(w.Body.String(), "unchanged console") {
		t.Fatalf("console fallback changed: %s", w.Body)
	}
}
