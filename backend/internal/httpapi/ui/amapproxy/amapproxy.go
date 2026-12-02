// Package amapproxy serves the AMap JS SDK's service-host path for the admin
// console. With a service host configured, the SDK sends its REST, style
// and vector requests to <origin>/_AMapService/... instead of AMap's hosts.
// The proxy forwards to fixed AMap upstreams and adds the platform's write-only
// security code. The console obtains a short-lived ticket for its opaque map
// frame. Regular console requests retain the referrer check.
package amapproxy

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
)

// PathPrefix is the path the SDK calls when a service host is configured.
const PathPrefix = "/_AMapService/"

// FramePath is the console document that runs the SDK in an opaque sandbox.
const FramePath = "/_amap/frame.html"

const telemetryPath = "/v3/log/init"

var telemetryCallback = regexp.MustCompile(`^jsonp_[0-9]+_[0-9]+_$`)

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
	var key frameTicketKey
	rand.Read(key[:])
	client := &http.Client{
		Timeout: 20 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return errors.New("map service redirected")
		},
		Transport: &http.Transport{MaxIdleConnsPerHost: 8, ResponseHeaderTimeout: 15 * time.Second},
	}
	proxy := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Add("Vary", "Origin, Referer")

		if r.URL.Path == PathPrefix+"frame-ticket" {
			key.serveTicket(w, r, consoleOrigin(r, origin))
			return
		}
		path, ok := key.servicePath(w, r, origin)
		if !ok {
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		// The upstream rules match on the path that follows the prefix, which
		// keeps its leading slash after the prefix is removed.
		upstream, ok := upstreamFor((&url.URL{Path: path}).EscapedPath())
		if !ok {
			http.Error(w, "unknown map service path", http.StatusNotFound)
			return
		}
		query := r.URL.Query()
		query.Del("jscode")
		var callback string
		if callbacks, present := query["callback"]; path == telemetryPath && present {
			if len(callbacks) != 1 || !telemetryCallback.MatchString(callbacks[0]) {
				http.Error(w, "invalid map telemetry callback", http.StatusBadRequest)
				return
			}
			callback = callbacks[0]
		}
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
			// Let the transport negotiate and decode gzip for JSONP validation.
			if callback != "" && r.Method == http.MethodGet && name == "Accept-Encoding" {
				continue
			}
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
		if callback != "" && r.Method == http.MethodGet && res.StatusCode == http.StatusOK {
			mediaType, _, _ := mime.ParseMediaType(res.Header.Get("Content-Type"))
			if mediaType == "application/json" || mediaType == "application/octet-stream" {
				serveTelemetryJSONP(w, res.Body, callback)
				return
			}
		}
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

func serveTelemetryJSONP(w http.ResponseWriter, source io.Reader, callback string) {
	// AMap may label this callback as JSON or binary data. Both go through
	// the exact callback and JSON validation before being served as script.
	const maxSize = 64 << 10
	body, err := io.ReadAll(io.LimitReader(source, maxSize+1))
	call := bytes.TrimSuffix(bytes.TrimSpace(body), []byte(";"))
	payload, hasCallback := bytes.CutPrefix(call, []byte(callback+"("))
	payload, hasClosingParen := bytes.CutSuffix(bytes.TrimSpace(payload), []byte(")"))
	if err != nil || len(body) > maxSize || !hasCallback || !hasClosingParen || !json.Valid(payload) {
		http.Error(w, "invalid map telemetry response", http.StatusBadGateway)
		return
	}
	w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
	_, _ = w.Write(body)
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

func originOf(parsed *url.URL) string {
	if parsed == nil || parsed.User != nil || parsed.Scheme == "" || parsed.Host == "" {
		return ""
	}
	return parsed.Scheme + "://" + parsed.Host
}

func isMapFrameRequest(r *http.Request, referer *url.URL, allowedOrigin string) bool {
	origins := r.Header.Values("Origin")
	if len(origins) != 1 || origins[0] != "null" || referer == nil || referer.EscapedPath() != FramePath {
		return false
	}
	return originOf(referer) == allowedOrigin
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
