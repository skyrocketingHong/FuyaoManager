// Package ui serves the built admin console next to the management API.
package ui

import (
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/ui/amapproxy"
)

// antd uses inline styles. The map frame loads its SDK under its own policy.
const uiCSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"

// The SDK uses eval for renderer modules.
// Only the opaque frame gets those permissions. Service requests go through
// amapproxy, while initialization and the standard basemap CDN are direct.
const amapFrameCSP = "default-src 'none'; sandbox allow-scripts; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; " +
	"script-src 'self' 'unsafe-inline' 'unsafe-eval' https://webapi.amap.com https://jsapi-service.amap.com; " +
	"style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.amap.com https://*.autonavi.com; worker-src blob:; " +
	"connect-src 'self' https://jsapi.amap.com/web/init https://jsapi.amap.com/web_map/get_tile https://o4.amap.com/style/ https://o4.amap.com/icon/ " +
	"https://jsapi-data1.amap.com/tile/ https://jsapi-data2.amap.com/tile/ https://jsapi-data3.amap.com/tile/ " +
	"https://jsapi-data4.amap.com/tile/ https://jsapi-data5.amap.com/tile/ " +
	"https://o1.amap.com/combo https://o2.amap.com/combo https://o3.amap.com/combo https://o4.amap.com/combo https://o5.amap.com/combo https://o3.amap.com/tile/ " +
	"https://glyph.amap.com https://glyph01.amap.com https://glyph02.amap.com https://glyph03.amap.com https://glyph04.amap.com " +
	"https://sdf.amap.com/getsdfdata https://sdf01.amap.com/getsdfdata https://sdf02.amap.com/getsdfdata https://sdf03.amap.com/getsdfdata https://sdf04.amap.com/getsdfdata"

// Handler serves the built admin console for non-API paths and delegates
// everything under /api/ to the management API. The console is a static SPA:
// unknown paths fall back to index.html so deep links survive reloads.
//
// Headers: the document itself is never cached (redeploys must apply on
// reload); hashed assets under /assets/ may be cached. A restrictive CSP
// keeps the console self-contained (antd requires inline styles).
func Handler(api http.Handler, uiDir string, previewHost ...string) http.Handler {
	return HandlerWithDecorations(api, uiDir, "", previewHost...)
}

// HandlerWithDecorations serves operator-installed browser releases from a
// directory independent of the console's own release pointer.
func HandlerWithDecorations(api http.Handler, uiDir, decorationsDir string, previewHost ...string) http.Handler {
	root, err := filepath.Abs(uiDir)
	if err != nil {
		panic("resolve UI dir: " + err.Error())
	}
	indexFile := filepath.Join(root, "index.html")
	fileServer := http.FileServer(http.Dir(root))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if len(previewHost) > 0 {
			parsed, _ := url.Parse("http://" + r.Host)
			if parsed != nil && parsed.User == nil && strings.EqualFold(parsed.Hostname(), previewHost[0]) {
				api.ServeHTTP(w, r)
				return
			}
		}
		if strings.HasPrefix(r.URL.Path, "/api/") || r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/preview/") || r.URL.Path == "/preview" {
			api.ServeHTTP(w, r)
			return
		}
		if r.URL.Path == decorationPrefix || strings.HasPrefix(r.URL.Path, decorationPrefix+"/") {
			serveDecoration(w, r, decorationsDir)
			return
		}
		if r.URL.Path == amapproxy.FramePath {
			w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
			serveDocument(w, r, filepath.Join(root, amapproxy.FramePath), amapFrameCSP)
			return
		}

		clean := filepath.Clean("/" + r.URL.Path)
		candidate := filepath.Join(root, clean)
		// Path-traversal guard: the cleaned candidate must stay inside root.
		if candidate != root && !strings.HasPrefix(candidate, root+string(os.PathSeparator)) {
			http.NotFound(w, r)
			return
		}
		info, err := os.Stat(candidate)
		fromPrevious := false
		if err != nil && strings.HasPrefix(clean, "/assets/") && filepath.Base(root) == "current" {
			// The updater keeps the console's previous release beside the
			// pointer; hashed assets requested by a tab opened before a
			// console update are served from there.
			if previous, statErr := os.Stat(filepath.Join(filepath.Dir(root), "previous", clean)); statErr == nil && !previous.IsDir() {
				candidate = filepath.Join(filepath.Dir(root), "previous", clean)
				info, err = previous, nil
				fromPrevious = true
			}
		}
		if err != nil || info.IsDir() {
			serveDocument(w, r, indexFile, uiCSP)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", uiCSP)
		if strings.HasPrefix(clean, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=86400")
		} else {
			w.Header().Set("Cache-Control", "no-store")
		}
		if fromPrevious {
			http.ServeFile(w, r, candidate)
			return
		}
		fileServer.ServeHTTP(w, r)
	})
}

func serveDocument(w http.ResponseWriter, r *http.Request, filename, policy string) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", policy)
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	http.ServeFile(w, r, filename)
}
