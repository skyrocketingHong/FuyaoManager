// Package amapproxy serves the AMap JS SDK's service-host path for the admin
// console. With a service host configured, the SDK sends its REST, style
// and vector requests to <origin>/_AMapService/... instead of AMap's hosts,
// so the console's content security policy needs no third-party script or
// connection source. The proxy forwards to fixed AMap upstreams only, adds
// the platform's write-only security code, and answers the console's own
// origin alone.
package amapproxy

import (
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
)

// PathPrefix is the path the SDK calls when a service host is configured.
const PathPrefix = "/_AMapService/"

// SecurityCode reads the AMap security code stored for the console's
// platform library. It is read on every request so a saved code applies
// without a restart; the file is small and cached by the content store.
type SecurityCode func() (string, error)

// New returns middleware for the console origin: it answers the SDK's
// service-host requests itself and passes everything else to next. code may
// be nil (no code stored): requests then go out without jscode, as an
// unproxied key would.
func New(origin string, code SecurityCode, next http.Handler) http.Handler {
	origin = strings.TrimSuffix(origin, "/")
	client := &http.Client{
		Timeout:   20 * time.Second,
		Transport: &http.Transport{MaxIdleConnsPerHost: 8, ResponseHeaderTimeout: 15 * time.Second},
	}
	proxy := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Only the console's own pages may use the proxy.
		if origin != "" && refererOrigin(r) != origin {
			http.Error(w, "forbidden referer", http.StatusForbidden)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		// The upstream rules match on the path that follows the prefix, which
		// keeps its leading slash after the prefix is removed.
		upstream, ok := upstreamFor("/" + strings.TrimPrefix(r.URL.Path, PathPrefix))
		if !ok {
			http.Error(w, "unknown map service path", http.StatusNotFound)
			return
		}
		query := r.URL.Query()
		if code != nil {
			if value, err := code(); err == nil && value != "" {
				query.Set("jscode", value)
			}
		}
		target := upstream + "?" + query.Encode()
		req, err := http.NewRequestWithContext(r.Context(), r.Method, target, nil)
		if err != nil {
			http.Error(w, "bad upstream request", http.StatusBadGateway)
			return
		}
		// The SDK's hosts expect their own Host and no console cookies.
		req.Host = hostOf(upstream)
		for _, name := range []string{"Accept", "Accept-Encoding", "If-None-Match", "If-Modified-Since"} {
			if value := r.Header.Get(name); value != "" {
				req.Header.Set(name, value)
			}
		}
		res, err := client.Do(req)
		if err != nil {
			http.Error(w, "map service unreachable", http.StatusBadGateway)
			return
		}
		defer res.Body.Close()
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		for _, name := range []string{"Content-Type", "Content-Encoding", "ETag", "Last-Modified"} {
			if value := res.Header.Get(name); value != "" {
				w.Header().Set(name, value)
			}
		}
		w.WriteHeader(res.StatusCode)
		if r.Method != http.MethodHead {
			_, _ = io.Copy(w, res.Body)
		}
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, PathPrefix) {
			proxy.ServeHTTP(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// upstreamFor maps a service path to the AMap host that serves it, after
// the published-site Caddy rule (deploy/caddy in FuyaoHomepage). A variable
// so tests can point it at a local server.
var upstreamFor = func(path string) (string, bool) {
	switch {
	case strings.HasPrefix(path, "/v4/map/styles"):
		return "https://webapi.amap.com" + path, true
	case strings.HasPrefix(path, "/v3/vectormap"):
		return "https://fmap01.amap.com" + path, true
	case strings.HasPrefix(path, "/v3/") || strings.HasPrefix(path, "/v4/") || strings.HasPrefix(path, "/v5/"):
		return "https://restapi.amap.com" + path, true
	}
	return "", false
}

func hostOf(raw string) string {
	parsed, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	return parsed.Host
}

func refererOrigin(r *http.Request) string {
	parsed, err := url.Parse(r.Header.Get("Referer"))
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return ""
	}
	return parsed.Scheme + "://" + parsed.Host
}

// PlatformSecurityCode reads the console's AMap security code from the
// platform content library.
func PlatformSecurityCode(store *content.Store) SecurityCode {
	if store == nil {
		return nil
	}
	return func() (string, error) {
		config, _, _, err := store.GetSiteConfig(content.PlatformScopeID)
		if err != nil {
			return "", err
		}
		return config.Services.Amap.SecurityCode, nil
	}
}
