package amapproxy

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestFrameTicketFromConsole(t *testing.T) {
	const origin = "https://manager.example"
	proxy := New(origin, nil, http.NotFoundHandler())
	for _, tc := range []struct {
		origins []string
		method  string
		want    int
	}{
		{[]string{origin}, http.MethodPost, 200},
		{nil, http.MethodPost, 403},
		{[]string{"null"}, http.MethodPost, 403},
		{[]string{"https://other.example"}, http.MethodPost, 403},
		{[]string{origin, origin}, http.MethodPost, 403},
		{[]string{origin}, http.MethodGet, 405},
	} {
		req := httptest.NewRequest(tc.method, PathPrefix+"frame-ticket", nil)
		for _, header := range tc.origins {
			req.Header.Add("Origin", header)
		}
		rec := httptest.NewRecorder()
		proxy.ServeHTTP(rec, req)
		if rec.Code != tc.want || rec.Header().Get("Cache-Control") != "no-store" || rec.Header().Get("Access-Control-Allow-Origin") != "" {
			t.Errorf("request from %q with %s: status %d, headers %v", tc.origins, tc.method, rec.Code, rec.Header())
		}
	}
}

func requestTicket(t *testing.T, proxy http.Handler, origin string) string {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, origin+PathPrefix+"frame-ticket", nil)
	req.Header.Set("Origin", origin)
	rec := httptest.NewRecorder()
	proxy.ServeHTTP(rec, req)
	var data struct {
		Ticket    string
		ExpiresIn int
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &data); rec.Code != 200 || err != nil || data.Ticket == "" || data.ExpiresIn != 3600 {
		t.Fatalf("ticket response: status %d, JSON error %v", rec.Code, err)
	}
	return data.Ticket
}

func TestOpaqueFrameUsesTicketWithoutReferer(t *testing.T) {
	const origin = "https://manager.example"
	const callback = "jsonp_123456_1234567890123_"
	body := callback + `({"status":"1"})`
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.URL.Path != telemetryPath || req.URL.Query().Get("jscode") != "platform-code" || req.URL.Query().Get("callback") != callback {
			t.Error("unexpected upstream path or query")
		}
		if req.Header.Get("Cookie") != "" || req.Header.Get("Origin") != "" || req.Header.Get("Referer") != "" {
			t.Error("forwarded a browser credential or source header")
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		io.WriteString(w, body)
	}))
	defer upstream.Close()
	withUpstream(t, upstream)
	proxy := New(origin, func() (string, error) { return "platform-code", nil }, http.NotFoundHandler())
	ticket := requestTicket(t, proxy, origin)
	for _, tc := range []struct {
		name, ticket, origin, referer, mode, dest string
		want                                      int
	}{
		{"opaque JSONP", ticket, "null", "", "no-cors", "script", 200},
		{"opaque data", ticket, "null", "", "cors", "empty", 200},
		{"JSONP without Origin", ticket, "", "", "no-cors", "script", 200},
		{"data without Origin", ticket, "", "", "cors", "empty", 403},
		{"foreign Origin", ticket, "https://other.example", "", "no-cors", "script", 403},
		{"foreign Referer", ticket, "null", "https://other.example", "", "", 403},
		{"tampered ticket", ticket + "a", "null", "", "no-cors", "script", 403},
		{"wrong process", requestTicket(t, New(origin, nil, http.NotFoundHandler()), origin), "null", "", "cors", "empty", 403},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, PathPrefix+"frame/"+tc.ticket+telemetryPath+"?callback="+callback+"&jscode=caller", nil)
			req.Header.Set("Cookie", "session=test")
			req.Header.Set("Sec-Fetch-Site", "cross-site")
			req.Header.Set("Sec-Fetch-Mode", tc.mode)
			req.Header.Set("Sec-Fetch-Dest", tc.dest)
			if tc.origin != "" {
				req.Header.Set("Origin", tc.origin)
			}
			if tc.referer != "" {
				req.Header.Set("Referer", tc.referer)
			}
			rec := httptest.NewRecorder()
			proxy.ServeHTTP(rec, req)
			wantCORS := ""
			if tc.want == 200 && tc.origin == "null" {
				wantCORS = "null"
			}
			if rec.Code != tc.want || rec.Header().Get("Access-Control-Allow-Origin") != wantCORS || rec.Header().Get("Access-Control-Allow-Credentials") != "" {
				t.Fatalf("status %d, ACAO %q", rec.Code, rec.Header().Get("Access-Control-Allow-Origin"))
			}
			if tc.want == 200 && (rec.Body.String() != body || !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/javascript") || rec.Header().Get("X-Content-Type-Options") != "nosniff") {
				t.Error("JSONP validation or forwarding failed")
			}
		})
	}
}

func TestFrameTicketLifetimeAndOrigin(t *testing.T) {
	now := time.Unix(100000, 0)
	var key frameTicketKey
	const console = "https://manager.example"
	ticket := key.issue(console, now)
	if !key.valid(ticket, console, now) || !key.valid(ticket, console, now.Add(time.Hour-time.Second)) {
		t.Fatal("fresh ticket did not survive its lifetime")
	}
	if key.valid(ticket, console, now.Add(time.Hour)) || key.valid(ticket, "https://other.example", now) {
		t.Fatal("ticket passed outside its expiration or origin")
	}
	if ticket == key.issue(console, now) {
		t.Fatal("tickets need independent nonces")
	}
}

func TestTicketIssuerWithDevelopmentHost(t *testing.T) {
	const console = "http://localhost:5174"
	proxy := New("", nil, http.NotFoundHandler())
	requestTicket(t, proxy, console)
	req := httptest.NewRequest(http.MethodPost, console+PathPrefix+"frame-ticket", nil)
	req.Header.Set("Origin", "https://other.example")
	req.Header.Set("X-Forwarded-Host", "other.example")
	req.Header.Set("X-Forwarded-Proto", "https")
	rec := httptest.NewRecorder()
	proxy.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Errorf("forwarded headers changed issuer's trusted origin: status %d", rec.Code)
	}
}

func TestProxyKeepsSecurityCodeAtFixedUpstream(t *testing.T) {
	target := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		t.Error("proxy followed the provider redirect")
	}))
	defer target.Close()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.URL.Query().Has("jscode") {
			t.Error("caller-supplied security code reached the provider")
		}
		http.Redirect(w, req, target.URL+"/redirected", http.StatusTemporaryRedirect)
	}))
	defer upstream.Close()
	withUpstream(t, upstream)
	const origin = "https://manager.example"
	proxy := New(origin, nil, http.NotFoundHandler())
	req := httptest.NewRequest(http.MethodGet, origin+PathPrefix+"v3/ip?jscode=caller", nil)
	req.Header.Set("Referer", origin+"/")
	rec := httptest.NewRecorder()
	proxy.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadGateway || rec.Header().Get("Location") != "" {
		t.Errorf("upstream redirect surfaced: status %d", rec.Code)
	}
}
