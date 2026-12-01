package amapproxy

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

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
