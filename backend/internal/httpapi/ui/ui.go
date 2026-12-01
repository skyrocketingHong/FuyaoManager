// Package ui serves the built admin console next to the management API.
package ui

import (
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

// uiCSP keeps the console self-contained: same-origin scripts, connections,
// and fonts; antd's runtime styling requires inline styles. The console
// never embeds third-party content, with one named exception: the Places
// map picker loads the AMap browser SDK from its script host and plugin CDN.
// The SDK runs one inline size probe (it needs 'unsafe-inline' for
// scripts) and, behind the same-origin service proxy (amapproxy), sends its
// data requests to this origin instead of AMap's REST hosts; only map
// tiles may still come from AMap and Autonavi image hosts.
const uiCSP = "default-src 'self'; script-src 'self' 'unsafe-inline' https://webapi.amap.com https://jsapi-service.amap.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.amap.com https://*.autonavi.com; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"

// Handler serves the built admin console for non-API paths and delegates
// everything under /api/ to the management API. The console is a static SPA:
// unknown paths fall back to index.html so deep links survive reloads.
//
// Headers: the document itself is never cached (redeploys must apply on
// reload); hashed assets under /assets/ may be cached. A restrictive CSP
// keeps the console self-contained (antd requires inline styles).
func Handler(api http.Handler, uiDir string, previewHost ...string) http.Handler {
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
			serveIndex(w, r, indexFile)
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

func serveIndex(w http.ResponseWriter, r *http.Request, indexFile string) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", uiCSP)
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	http.ServeFile(w, r, indexFile)
}
