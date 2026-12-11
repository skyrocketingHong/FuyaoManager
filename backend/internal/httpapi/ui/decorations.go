package ui

import (
	"net/http"
	"os"
	"path"
	"regexp"
	"strings"
	"time"
)

const decorationPrefix = "/decorations"

var decorationAsset = regexp.MustCompile(`^versions/(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)/(index\.js|runtime/index\.js|style\.css|packs/decoration\.(seasonal|festivals|snow)/assets/(?:[a-z][a-z0-9-]*/){0,2}[a-z][a-z0-9-]*\.(svg|png))$`)

func serveDecoration(w http.ResponseWriter, r *http.Request, root string) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	name := strings.TrimPrefix(r.URL.Path, decorationPrefix+"/")
	if root == "" || (name != "current.json" && !decorationAsset.MatchString(name)) {
		http.NotFound(w, r)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	file, err := os.OpenInRoot(root, name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}

	switch path.Ext(name) {
	case ".json":
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
	case ".js":
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	case ".css":
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
	case ".svg":
		w.Header().Set("Content-Type", "image/svg+xml")
		w.Header().Set("Content-Security-Policy", "sandbox; script-src 'none'; object-src 'none'; frame-ancestors 'none'")
	case ".png":
		w.Header().Set("Content-Type", "image/png")
	}
	if name != "current.json" {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	}
	// The pointer is replaced atomically and must be re-read on every page
	// load, including successive activations within the same second.
	modified := info.ModTime()
	if name == "current.json" {
		modified = time.Time{}
	}
	http.ServeContent(w, r, path.Base(name), modified, file)
}
