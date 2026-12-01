package caddymanage

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestManagedEntranceLifecycle(t *testing.T) {
	f := setupEngine(t)
	config := entrancePolicy{MasterFile: f.reg.MasterFile, SourceFile: f.reg.SourceFile, Domains: []string{"*.example.test", "127.0.0.1"}, Listeners: []EntranceListener{{ID: "local", IP: "127.0.0.1", Port: 8081, Protocol: "http"}}, Upstreams: map[string]string{"blog": "http://127.0.0.1:9001"}}
	policyPath := filepath.Join(filepath.Dir(f.engine.registryRoot), "entrances.json")
	raw, _ := json.Marshal(config)
	if err := os.WriteFile(policyPath, raw, 0600); err != nil {
		t.Fatal(err)
	}
	key := ManagedSiteKey("redirect", "12345678-1234-4123-8123-123456789abc")
	request := func(operation string, previous Result, settings Settings) Result {
		t.Helper()
		r := Request{SiteKey: key, Operation: operation, ExpectedDigest: previous.SourceDigest}
		if operation == "validate" {
			r.Settings = settings
		}
		if operation == "deploy" {
			r.ValidationID = previous.ValidationID
		}
		res, err := f.engine.Run(t.Context(), r)
		if err != nil {
			t.Fatalf("%s: %v", operation, err)
		}
		return res
	}
	current := request("adopt", Result{SourceDigest: Digest(nil)}, Settings{})
	apply := func(s Settings) Result {
		t.Helper()
		return request("deploy", request("validate", current, s), Settings{})
	}
	active := Settings{Entrance: &Entrance{Enabled: true, Hosts: []string{"red.example.test"}, Listener: "local", RedirectURL: "https://target.example.test", RedirectStatus: 307, KeepURI: true}}
	first := apply(active)
	content, _ := os.ReadFile(config.SourceFile)
	if !bytes.HasPrefix(content, f.source) || !strings.Contains(string(content), "redir \"https://target.example.test{uri}\" 307") || first.Settings.Entrance.Listener != "local" {
		t.Fatal(string(content), first)
	}
	current = first
	stopped := *active.Entrance
	stopped.Enabled = false
	current = apply(Settings{Entrance: &stopped})
	data, _ := os.ReadFile(config.SourceFile)
	if !bytes.Equal(data, f.source) {
		t.Fatal("disable replaced another source")
	}
	restored, err := f.engine.Run(t.Context(), Request{SiteKey: key, Operation: "rollback", RevisionID: first.RootRevisionID, ExpectedDigest: current.SourceDigest})
	if err != nil || !restored.Settings.Entrance.Enabled {
		t.Fatal(restored, err)
	}
	denied := *active.Entrance
	denied.Hosts = []string{"outside.invalid"}
	res, err := f.engine.Run(t.Context(), Request{SiteKey: key, Operation: "validate", ExpectedDigest: restored.SourceDigest, Settings: Settings{Entrance: &denied}})
	if !errors.Is(err, ErrPermission) || res.ValidationID != "" {
		t.Fatal(err, res)
	}
	metadata, err := f.engine.Run(t.Context(), Request{Operation: "entrance-options", SiteKey: "entrances"})
	options, _ := json.Marshal(metadata)
	if err != nil || strings.Contains(string(options), "/var/") || strings.Contains(string(options), ":9001") || !strings.Contains(string(options), "blog") {
		t.Fatal(string(options), err)
	}
}

func TestManagedEntranceRejectsConflictsAndUntrustedInputs(t *testing.T) {
	config := entrancePolicy{Domains: []string{"*.example.test", "*.fuyaoskyrocket.ing"}, Listeners: []EntranceListener{{ID: "public", IP: "0.0.0.0", Port: 443, Protocol: "https"}}, Upstreams: map[string]string{"docs": "http://127.0.0.1:8098"}}
	p := policy{Registration: Registration{Kind: "reverse_proxy", SiteKey: ManagedSiteKey("reverse_proxy", "12345678-1234-4123-8123-123456789abc")}, entrance: &config}
	entry := Entrance{Hosts: []string{"docs.example.test"}, Listener: "public", Enabled: true, Upstream: "docs"}
	settings, _ := NormalizeSettings(Settings{Entrance: &entry})
	e := &Engine{}
	good, err := e.renderSite(p, settings, "")
	if err != nil || !strings.Contains(string(good), `reverse_proxy "http://127.0.0.1:8098"`) {
		t.Fatal(err, string(good))
	}
	active := []byte(`{"apps":{"http":{"servers":{"http":{"listen":[":443"],"routes":[{"match":[{"host":["*.example.test"]}],"handle":[{"handler":"static_response","status_code":404}]}]}}}}}`)
	if !errors.Is(entranceConflict(active, p, &entry), ErrConflict) {
		t.Fatal("overlapping wildcard was accepted")
	}
	for _, change := range []func(*Entrance){func(v *Entrance) { v.Upstream = "http://127.0.0.1:2019" }, func(v *Entrance) { v.Hosts = []string{"manager.fuyaoskyrocket.ing"} }, func(v *Entrance) { v.Hosts = []string{"a.example.test\n}"} }, func(v *Entrance) { v.Listener = "0.0.0.0:2019" }} {
		bad := entry
		change(&bad)
		settings.Entrance = &bad
		if _, err := e.renderSite(p, settings, ""); err == nil {
			t.Fatal("accepted", bad)
		}
	}
}
