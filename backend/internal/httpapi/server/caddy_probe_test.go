package server

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"testing"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
)

func TestEntranceProbeChecksRedirectWithoutFollowingIt(t *testing.T) {
	destination := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Error("The probe followed a redirect")
		w.WriteHeader(http.StatusBadGateway)
	}))
	defer destination.Close()
	entry := &caddymanage.Entrance{Enabled: true, Hosts: []string{"127.0.0.1"}, Listener: "local", RedirectURL: destination.URL, RedirectStatus: 308, KeepURI: true}
	listener := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, destination.URL+r.URL.RequestURI(), http.StatusPermanentRedirect)
	}))
	defer listener.Close()
	endpoint, err := url.Parse(listener.URL)
	if err != nil {
		t.Fatal(err)
	}
	port, err := strconv.Atoi(endpoint.Port())
	if err != nil {
		t.Fatal(err)
	}
	binding := &caddymanage.EntranceListener{ID: "local", IP: endpoint.Hostname(), Port: port, Protocol: "http"}
	result, err := probeCaddyEntrance(t.Context(), listener.URL, "redirect", entry, binding)
	if err != nil || result.Status != "verified" || result.DNSStatus != "ip" || result.HTTPStatus != 308 {
		t.Fatalf("Unexpected result: %+v %v", result, err)
	}
	entry.RedirectStatus = 302
	result, err = probeCaddyEntrance(t.Context(), listener.URL, "redirect", entry, binding)
	if err != nil || result.Status != "unexpected" || result.HTTPStatus != 308 {
		t.Fatalf("Unexpected mismatched redirect result: %+v %v", result, err)
	}
	if _, err := probeCaddyEntrance(t.Context(), fmt.Sprintf("http://example.com:%d", port), "redirect", entry, binding); err == nil {
		t.Fatal("An origin outside the applied entry must be rejected")
	}
}
