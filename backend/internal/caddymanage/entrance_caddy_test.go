package caddymanage

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
)

type isolatedCaddy struct {
	binary, socket string
	env            []string
}

func (c isolatedCaddy) run(ctx context.Context, args ...string) ([]byte, error) {
	command := exec.CommandContext(ctx, c.binary, args...)
	command.Env = c.env
	return command.Output()
}
func (c isolatedCaddy) Adapt(ctx context.Context, path string) ([]byte, error) {
	return c.run(ctx, "adapt", "--config", path, "--adapter", "caddyfile")
}
func (c isolatedCaddy) Validate(ctx context.Context, path string) error {
	_, err := c.run(ctx, "validate", "--config", path, "--adapter", "caddyfile")
	return err
}
func (c isolatedCaddy) Reload(ctx context.Context, path string) error {
	_, err := c.run(ctx, "reload", "--address", "unix/"+c.socket, "--config", path, "--adapter", "caddyfile")
	return err
}
func (c isolatedCaddy) Active(ctx context.Context) ([]byte, error) {
	t := &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", c.socket)
	}}
	defer t.CloseIdleConnections()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://localhost/config/", nil)
	if err != nil {
		return nil, err
	}
	res, err := (&http.Client{Transport: t}).Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("active configuration status %d", res.StatusCode)
	}
	return io.ReadAll(res.Body)
}

type liveCaddyFixture struct {
	engine                 *Engine
	runner                 isolatedCaddy
	ctx                    context.Context
	port                   int
	sourcePath, sourceBody string
	initialSite            caddyconfig.Site
}

func startEntranceCaddy(t *testing.T, configure func(*entrancePolicy)) liveCaddyFixture {
	t.Helper()
	return startIsolatedCaddy(t, configure, false)
}

func startIsolatedCaddy(t *testing.T, configure func(*entrancePolicy), resume bool) liveCaddyFixture {
	t.Helper()
	binary := os.Getenv("FUYAO_TEST_CADDY")
	if binary == "" {
		t.Skip("FUYAO_TEST_CADDY is unset")
	}
	base, err := os.MkdirTemp("/tmp", "fuyao-entrance-")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(base) })
	base, err = filepath.EvalSymlinks(base)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 60*time.Second)
	t.Cleanup(cancel)
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "proxied") }))
	t.Cleanup(proxy.Close)
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := l.Addr().(*net.TCPAddr).Port
	_ = l.Close()
	root := filepath.Join(base, "imported")
	web := filepath.Join(base, "web", "old")
	registry := filepath.Join(base, "policy", "sites")
	for _, dir := range []string{root, web, registry} {
		if err := os.MkdirAll(dir, 0750); err != nil {
			t.Fatal(err)
		}
	}
	sock := filepath.Join(base, "admin.sock")
	runner := isolatedCaddy{binary: binary, socket: sock, env: append(os.Environ(), "XDG_DATA_HOME="+filepath.Join(base, "data"), "XDG_CONFIG_HOME="+filepath.Join(base, "config"))}
	master := filepath.Join(base, "Caddyfile")
	aggregate := filepath.Join(base, "managed.caddy")
	original := filepath.Join(root, "old.caddy")
	body := fmt.Sprintf("http://old.example.test:%d {\n bind 127.0.0.1\n root * %q\n file_server\n}\n", port, web)
	config := entrancePolicy{MasterFile: master, SourceFile: aggregate, Domains: []string{"*.example.test"}, Listeners: []EntranceListener{{ID: "web", IP: "127.0.0.1", Protocol: "http", Port: port}}, Upstreams: map[string]string{"test": proxy.URL}, AdoptionRoot: root, AdoptStaticRoots: []string{filepath.Join(base, "web")}}
	if configure != nil {
		configure(&config)
	}
	raw, _ := json.Marshal(config)
	for path, data := range map[string]string{master: fmt.Sprintf("{\n admin unix/%s\n auto_https off\n persist_config off\n}\nimport %q\nimport %q\n", sock, aggregate, original), aggregate: "# FuyaoManager managed entrances\n", original: body, filepath.Join(web, "index.html"): "original website", filepath.Join(filepath.Dir(registry), "entrances.json"): string(raw)} {
		if resume && path == master {
			data = strings.Replace(data, " persist_config off\n", "", 1)
		}
		if err := os.WriteFile(path, []byte(data), 0640); err != nil {
			t.Fatal(err)
		}
	}
	args := []string{"run", "--config", master, "--adapter", "caddyfile"}
	if resume {
		args = append(args, "--resume")
	}
	command := exec.CommandContext(ctx, binary, args...)
	command.Env = runner.env
	if err := command.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = command.Process.Kill(); _ = command.Wait() })
	var active []byte
	for deadline := time.Now().Add(6 * time.Second); time.Now().Before(deadline); {
		active, err = runner.Active(ctx)
		if err == nil {
			break
		}
		time.Sleep(25 * time.Millisecond)
	}
	if err != nil {
		t.Fatalf("Caddy startup: %v", err)
	}
	sites, err := caddyconfig.Parse(active)
	if err != nil || len(sites) != 1 {
		t.Fatal("discovery", sites, err)
	}
	engine := NewEngine(registry, filepath.Join(base, "state"), runner, os.Getegid())
	engine.ownerUID = uint32(os.Geteuid())

	return liveCaddyFixture{engine, runner, ctx, port, original, body, sites[0]}
}
func (f liveCaddyFixture) run(t *testing.T, req Request) Result {
	t.Helper()
	r, err := f.engine.Run(f.ctx, req)
	if err != nil {
		t.Fatalf("%s: %v", req.Operation, err)
	}
	return r
}
func (f liveCaddyFixture) apply(t *testing.T, key string, prev Result, entry Entrance) Result {
	t.Helper()
	validated := f.run(t, Request{Operation: "validate", SiteKey: key, ExpectedDigest: prev.SourceDigest, Settings: Settings{Entrance: &entry}})
	return f.run(t, Request{Operation: "deploy", SiteKey: key, ExpectedDigest: prev.SourceDigest, ValidationID: validated.ValidationID})
}
func TestRealCaddyAcquiresEditsAndRestoresEntrance(t *testing.T) {
	f := startEntranceCaddy(t, nil)
	id := "12345678-1234-4123-8123-123456789abc"
	key := ManagedSiteKey("static", id)
	run := func(r Request) Result { t.Helper(); return f.run(t, r) }
	candidate := run(Request{Operation: "entrance-candidate", SiteKey: f.initialSite.ID, SiteID: id})
	run(Request{Operation: "entrance-adopt", SiteKey: f.initialSite.ID, SiteID: id, ExpectedDigest: candidate.SourceDigest})
	first := run(Request{Operation: "adopt", SiteKey: key, ExpectedDigest: candidate.SourceDigest})
	unchanged, err := os.ReadFile(f.sourcePath)
	if err != nil || !bytes.Equal(unchanged, []byte(f.sourceBody)) || candidate.SourceDigest != first.SourceDigest {
		t.Fatal("adoption changed the source")
	}
	request := func(host string) (int, string, string) {
		req, err := http.NewRequestWithContext(f.ctx, http.MethodGet, "http://127.0.0.1:"+strconv.Itoa(f.port)+"/", nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Host = host
		client := &http.Client{CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
		res, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		data, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		return res.StatusCode, string(data), res.Header.Get("Location")
	}
	edited := *first.Settings.Entrance
	edited.Hosts = []string{"new.example.test"}
	changed := f.apply(t, key, first, edited)
	if c, body, _ := request("new.example.test"); c != 200 || body != "original website" {
		t.Fatalf("edited static status=%d body=%q", c, body)
	}
	live := run(Request{Operation: "inspect", SiteKey: key})
	if live.PreviousRootRevisionID != first.RootRevisionID || live.AppliedValidationID == "" || live.RolledBackToID != "" {
		t.Fatal("invalid applied receipt")
	}
	if live.OriginURL != "http://new.example.test:"+strconv.Itoa(f.port) {
		t.Fatalf("origin=%q", live.OriginURL)
	}
	active, err := f.runner.Active(f.ctx)
	if err != nil {
		t.Fatal(err)
	}
	sites, err := caddyconfig.Parse(active)
	if err != nil || len(sites) != 1 || sites[0].ManagedKey != key {
		t.Fatalf("updated discovery: %v %v", sites, err)
	}
	restored := run(Request{Operation: "rollback", SiteKey: key, ExpectedDigest: changed.SourceDigest, RevisionID: first.RootRevisionID})
	if restored.SourceDigest != candidate.SourceDigest {
		t.Fatal("original source not restored")
	}
	if _, body, _ := request("old.example.test"); body != "original website" {
		t.Fatal("restored site did not serve original bytes")
	}

	for _, kind := range []string{"redirect", "reverse_proxy"} {
		k := ManagedSiteKey(kind, id)
		prev := run(Request{Operation: "adopt", SiteKey: k, ExpectedDigest: Digest(nil)})
		v := Entrance{Enabled: true, Hosts: []string{strings.ReplaceAll(kind, "_", "-") + ".example.test"}, Listener: "web"}
		if kind == "redirect" {
			v.RedirectURL = "https://dest.example.test"
			v.RedirectStatus = 307
			v.KeepURI = true
		} else {
			v.Upstream = "test"
		}
		deployed := f.apply(t, k, prev, v)
		status, body, destination := request(v.Hosts[0])
		if kind == "redirect" && (status != 307 || destination != "https://dest.example.test/") {
			t.Fatalf("redirect %d %q", status, destination)
		}
		if kind == "reverse_proxy" && (status != 200 || body != "proxied") {
			t.Fatal("proxy", status, body)
		}
		v.Enabled = false
		f.apply(t, k, deployed, v)
		if got := run(Request{Operation: "inspect", SiteKey: k}); got.OriginURL != "" {
			t.Fatal("stopped site has origin", got.OriginURL)
		}
	}
}

func TestRealCaddyAcquiresOnlyApprovedRedirectAndProxy(t *testing.T) {
	for _, kind := range []string{"redirect", "reverse_proxy"} {
		t.Run(kind, func(t *testing.T) {
			f := startEntranceCaddy(t, nil)
			config, err := f.engine.readEntrancePolicy()
			if err != nil {
				t.Fatal(err)
			}
			content := "redir https://destination.example.test{uri} 308"
			if kind == "reverse_proxy" {
				content = "reverse_proxy " + config.Upstreams["test"]
			}
			install := func(extra string) caddyconfig.Site {
				t.Helper()
				source := fmt.Sprintf("http://old.example.test:%d {\n bind 127.0.0.1\n %s\n%s\n}\n", f.port, content, extra)
				if err := os.WriteFile(f.sourcePath, []byte(source), 0640); err != nil {
					t.Fatal(err)
				}
				if err := f.runner.Reload(f.ctx, config.MasterFile); err != nil {
					t.Fatal(err)
				}
				active, err := f.runner.Active(f.ctx)
				if err != nil {
					t.Fatal(err)
				}
				items, err := caddyconfig.Parse(active)
				if err != nil || len(items) != 1 {
					t.Fatal(items, err)
				}
				return items[0]
			}
			discovered := install("header X-Test preserved")
			id := "12345678-1234-4123-8123-123456789abc"
			check := Request{Operation: "entrance-candidate", SiteKey: discovered.ID, SiteID: id}
			if _, err := f.engine.Run(f.ctx, check); err == nil {
				t.Fatal("complex existing source was offered for acquisition")
			}
			discovered = install("")
			check.SiteKey = discovered.ID
			candidate := f.run(t, check)
			f.run(t, Request{Operation: "entrance-adopt", SiteKey: discovered.ID, SiteID: id, ExpectedDigest: candidate.SourceDigest})
			key := ManagedSiteKey(kind, id)
			prev := f.run(t, Request{Operation: "adopt", SiteKey: key, ExpectedDigest: candidate.SourceDigest})
			e := *prev.Settings.Entrance
			e.Hosts = []string{"new.example.test"}
			changed := f.apply(t, key, prev, e)
			f.run(t, Request{Operation: "rollback", SiteKey: key, ExpectedDigest: changed.SourceDigest, RevisionID: prev.RootRevisionID})
		})
	}
}
