package amapproxy

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestProxyCorrectsTheMediaTypeOfAMapTelemetryJSONP(t *testing.T) {
	const callback = "jsonp_123456_1234567890123_"
	const jsonp = callback + `({"status":"1"})`
	const telemetry = "v3/log/init?callback=" + callback
	const badResponse = "invalid map telemetry response\n"
	const badCallback = "invalid map telemetry callback\n"
	tests := []struct {
		name         string
		target       string
		upstreamBody string
		upstreamType string
		gzip         bool
		wantStatus   int
		wantType     string
		wantBody     string
	}{
		{
			name: "observed JSONP", target: telemetry, upstreamBody: jsonp,
			wantStatus: http.StatusOK, wantType: "application/javascript", wantBody: jsonp,
		},
		{
			name: "gzip JSONP", target: telemetry, upstreamBody: jsonp + ";", gzip: true,
			wantStatus: http.StatusOK, wantType: "application/javascript", wantBody: jsonp + ";",
		},
		{
			name: "binary response without a callback envelope", target: telemetry,
			upstreamType: "application/octet-stream", upstreamBody: "upstream unavailable",
			wantStatus: http.StatusBadGateway, wantType: "text/plain", wantBody: badResponse,
		},
		{
			name: "unrelated binary endpoint", target: "v3/vectormap/data", upstreamType: "application/octet-stream",
			upstreamBody: "map data", wantStatus: http.StatusOK, wantType: "application/octet-stream", wantBody: "map data",
		},
		{
			name: "ordinary JSON", target: "v3/log/init", upstreamBody: `{"status":"1"}`,
			wantStatus: http.StatusOK, wantType: "application/json", wantBody: `{"status":"1"}`,
		},
		{
			name: "another endpoint", target: "v3/log/init/other?callback=" + callback, upstreamBody: jsonp,
			wantStatus: http.StatusOK, wantType: "application/json", wantBody: jsonp,
		},
		{
			name: "wrong callback", target: telemetry, upstreamBody: `jsonp_1_2_({"status":"1"})`,
			wantStatus: http.StatusBadGateway, wantType: "text/plain", wantBody: badResponse,
		},
		{
			name: "additional code", target: telemetry, upstreamBody: jsonp + ";extra()",
			wantStatus: http.StatusBadGateway, wantType: "text/plain", wantBody: badResponse,
		},
		{
			name: "non-JSON payload", target: telemetry, upstreamBody: callback + "(undefined)",
			wantStatus: http.StatusBadGateway, wantType: "text/plain", wantBody: badResponse,
		},
		{
			name: "oversized payload", target: telemetry, upstreamBody: callback + `("` + strings.Repeat("x", 64<<10) + `")`,
			wantStatus: http.StatusBadGateway, wantType: "text/plain", wantBody: badResponse,
		},
		{
			name: "invalid callback", target: "v3/log/init?callback=unrelated",
			wantStatus: http.StatusBadRequest, wantType: "text/plain", wantBody: badCallback,
		},
		{
			name: "duplicate callback", target: telemetry + "&callback=" + callback,
			wantStatus: http.StatusBadRequest, wantType: "text/plain", wantBody: badCallback,
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if tc.wantStatus == http.StatusBadRequest {
					t.Error("request with invalid callback reached AMap")
				}
				mediaType := tc.upstreamType
				if mediaType == "" {
					mediaType = "application/json; charset=utf-8"
				}
				w.Header().Set("Content-Type", mediaType)
				if tc.gzip {
					if r.Header.Get("Accept-Encoding") != "gzip" {
						t.Errorf("Accept-Encoding = %q, want gzip via the transport", r.Header.Get("Accept-Encoding"))
					}
					w.Header().Set("Content-Encoding", "gzip")
					encoded := gzip.NewWriter(w)
					defer encoded.Close()
					_, _ = io.WriteString(encoded, tc.upstreamBody)
					return
				}
				_, _ = io.WriteString(w, tc.upstreamBody)
			}))
			defer upstream.Close()
			withUpstream(t, upstream)
			req := httptest.NewRequest(http.MethodGet, PathPrefix+tc.target, nil)
			req.Header.Set("Referer", "https://manager.example/content/footprints")
			req.Header.Set("Accept-Encoding", "gzip, br")
			recorder := httptest.NewRecorder()
			New("https://manager.example", nil, http.NotFoundHandler()).ServeHTTP(recorder, req)
			contentType, _, _ := strings.Cut(recorder.Header().Get("Content-Type"), ";")
			if recorder.Code != tc.wantStatus || contentType != tc.wantType || recorder.Body.String() != tc.wantBody {
				t.Errorf("status=%d content-type=%q body=%q", recorder.Code, contentType, recorder.Body.String()[:min(recorder.Body.Len(), 100)])
			}
			if recorder.Header().Get("X-Content-Type-Options") != "nosniff" {
				t.Error("proxy response must retain nosniff")
			}
			if tc.gzip && recorder.Header().Get("Content-Encoding") != "" {
				t.Errorf("decoded response retains Content-Encoding: %q", recorder.Header().Get("Content-Encoding"))
			}
		})
	}
}

// serveable replaces the fixed AMap upstreams with a test server recording
// what the proxy sends; upstreamFor is a pure function, so the test rewrites
// the scheme+host of the target it returns.
func withUpstream(t *testing.T, upstream *httptest.Server) {
	t.Helper()
	original := upstreamFor
	upstreamFor = func(path string) (string, bool) {
		if _, ok := original(path); !ok {
			return "", false
		}
		parsed, _ := url.Parse(upstream.URL)
		return parsed.Scheme + "://" + parsed.Host + path, true
	}
	t.Cleanup(func() { upstreamFor = original })
}

func TestProxyForwardsToAMapWithTheStoredCodeAndOnlyForTheConsole(t *testing.T) {
	var seen []string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = append(seen, r.Host+" "+r.URL.RequestURI())
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"status":"1"}`)
	}))
	defer upstream.Close()
	withUpstream(t, upstream)
	next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "console")
	})
	proxy := New("https://manager.example", func() (string, error) { return "secret-code", nil }, next)

	do := func(method, target, referer string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, target, nil)
		if referer != "" {
			req.Header.Set("Referer", referer)
		}
		recorder := httptest.NewRecorder()
		proxy.ServeHTTP(recorder, req)
		return recorder
	}

	// Paths outside the service prefix reach the console untouched.
	if recorder := do(http.MethodGet, "/content/footprints", "https://manager.example/x"); recorder.Code != 200 || recorder.Body.String() != "console" {
		t.Fatalf("console request did not pass through: %d %q", recorder.Code, recorder.Body.String())
	}

	// The SDK's service families (styles, vectors, REST) are forwarded
	// with the key kept and the stored code added.
	for _, path := range []string{
		"/_AMapService/v4/map/styles?key=k",
		"/_AMapService/v3/vectormap?key=k",
		"/_AMapService/v3/geocode/regeo?key=k",
	} {
		recorder := do(http.MethodGet, path, "https://manager.example/content/footprints")
		if recorder.Code != 200 || recorder.Body.String() != `{"status":"1"}` {
			t.Fatalf("GET %s: status=%d body=%q", path, recorder.Code, recorder.Body.String())
		}
		if recorder.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("GET %s: proxy responses must not be cached", path)
		}
		// The recorded Host is the test upstream's; the path, the kept key
		// and the added code are what the proxy decides.
		last := seen[len(seen)-1]
		parts := strings.SplitN(last, " ", 2)
		upstreamPath, upstreamQuery, _ := strings.Cut(parts[1], "?")
		values, _ := url.ParseQuery(upstreamQuery)
		wantPath := strings.SplitN(path, "?", 2)[0][len("/_AMapService"):]
		if upstreamPath != wantPath || values.Get("key") != "k" || values.Get("jscode") != "secret-code" {
			t.Fatalf("GET %s reached the upstream as %q", path, last)
		}
	}

	// The code never appears in a response, whatever the upstream says.
	for _, recorder := range []*httptest.ResponseRecorder{do(http.MethodGet, "/_AMapService/v3/ip?key=k", "https://manager.example/")} {
		if strings.Contains(recorder.Body.String(), "secret-code") {
			t.Fatal("the security code leaked into a response")
		}
	}

	// Another origin's page may not turn the console into an open proxy.
	if recorder := do(http.MethodGet, "/_AMapService/v3/ip?key=k", "https://evil.example/"); recorder.Code != http.StatusForbidden {
		t.Fatalf("foreign referer was served: %d", recorder.Code)
	}
	if recorder := do(http.MethodGet, "/_AMapService/v3/ip?key=k", ""); recorder.Code != http.StatusForbidden {
		t.Fatalf("missing referer was served: %d", recorder.Code)
	}
	// Only the known AMap service paths go out; nothing else is forwarded.
	before := len(seen)
	if recorder := do(http.MethodGet, "/_AMapService/../../etc/passwd", "https://manager.example/"); recorder.Code != http.StatusNotFound || len(seen) != before {
		t.Fatalf("unknown service path forwarded: %d seen=%d", recorder.Code, len(seen)-before)
	}
	if recorder := do(http.MethodPost, "/_AMapService/v3/ip?key=k", "https://manager.example/"); recorder.Code != http.StatusMethodNotAllowed || len(seen) != before {
		t.Fatalf("write method forwarded: %d", recorder.Code)
	}
}

func TestProxyWithoutConsoleOriginServesAnyReferer(t *testing.T) {
	// A console served without a configured RP origin (local development)
	// keeps working: the referer check only applies when the origin is known.
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "ok")
	}))
	defer upstream.Close()
	withUpstream(t, upstream)
	proxy := New("", nil, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	recorder := httptest.NewRecorder()
	proxy.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/_AMapService/v3/ip?key=k", nil))
	if recorder.Code != 200 || strings.Contains(recorder.Body.String(), "jscode") {
		t.Fatalf("proxied request without code failed: %d %q", recorder.Code, recorder.Body.String())
	}
}

func TestProxyAllowsOnlyTheSandboxedMapFrameToReadCrossOrigin(t *testing.T) {
	const console = "https://manager.example"
	const local = "http://localhost:5174"
	const backend = "http://127.0.0.1:8787"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// The provider's permissive CORS headers must not reach the browser.
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		_, _ = io.WriteString(w, "map data")
	}))
	defer upstream.Close()
	withUpstream(t, upstream)

	tests := []struct {
		name        string
		console     string
		requestHost string
		referer     string
		origin      string
		wantStatus  int
		wantOrigin  string
	}{
		{
			name: "production frame through reverse proxy", console: console, requestHost: backend,
			referer: console + FramePath, origin: "null", wantStatus: 200, wantOrigin: "null",
		},
		{
			name: "configured development frame", console: local, requestHost: local,
			referer: local + FramePath, origin: "null", wantStatus: 200, wantOrigin: "null",
		},
		{
			name: "unconfigured development frame", requestHost: local,
			referer: local + FramePath, origin: "null", wantStatus: 200, wantOrigin: "null",
		},
		{
			name: "ordinary same-origin request", console: console, requestHost: backend,
			referer: console + "/content/footprints", wantStatus: 200,
		},
		{
			name: "opaque origin on another console page", console: console, requestHost: backend,
			referer: console + "/content/footprints", origin: "null", wantStatus: 200,
		},
		{
			name: "frame path prefix is insufficient", console: console, requestHost: backend,
			referer: console + FramePath + "/other", origin: "null", wantStatus: 200,
		},
		{
			name: "foreign origin header", console: console, requestHost: backend,
			referer: console + FramePath, origin: "https://other.example", wantStatus: 200,
		},
		{
			name: "foreign frame referrer", console: console, requestHost: backend,
			referer: "https://other.example" + FramePath, origin: "null", wantStatus: 403,
		},
		{
			name: "foreign frame with unconfigured origin", requestHost: local,
			referer: "http://other.example" + FramePath, origin: "null", wantStatus: 200,
		},
		{
			name: "different scheme with unconfigured origin", requestHost: local,
			referer: "https://localhost:5174" + FramePath, origin: "null", wantStatus: 200,
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tc.requestHost+PathPrefix+"v3/ip", nil)
			req.Header.Set("Referer", tc.referer)
			if tc.origin != "" {
				req.Header.Set("Origin", tc.origin)
			}
			// Unconfigured development uses the received Host, never caller-supplied forwarding headers.
			referer, err := url.Parse(tc.referer)
			if err != nil {
				t.Fatal(err)
			}
			req.Header.Set("X-Forwarded-Host", referer.Host)
			req.Header.Set("X-Forwarded-Proto", referer.Scheme)
			recorder := httptest.NewRecorder()
			New(tc.console, nil, http.NotFoundHandler()).ServeHTTP(recorder, req)
			headers := recorder.Header()
			if recorder.Code != tc.wantStatus || headers.Get("Access-Control-Allow-Origin") != tc.wantOrigin {
				t.Errorf("status=%d ACAO=%q, want %d and %q", recorder.Code, headers.Get("Access-Control-Allow-Origin"), tc.wantStatus, tc.wantOrigin)
			}
			if headers.Get("Access-Control-Allow-Credentials") != "" || headers.Get("Cache-Control") != "no-store" {
				t.Error("proxy credentials or caching policy changed")
			}
			if headers.Get("Vary") != "Origin, Referer" {
				t.Errorf("Vary = %q", headers.Get("Vary"))
			}
		})
	}
}
