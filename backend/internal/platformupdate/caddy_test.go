package platformupdate

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

type caddyServiceFixture struct {
	running string
	reject  string
}

func (f *caddyServiceFixture) RunningBinary(_ context.Context, path string) (string, error) {
	data, err := os.ReadFile(path)
	if err != nil || string(data) != f.running {
		return "", errors.New("different running binary")
	}
	return f.running, nil
}

func (f *caddyServiceFixture) VerifyBinary(_ context.Context, path, version string) error {
	data, err := os.ReadFile(path)
	if err != nil || string(data) != version || f.reject == version {
		return errors.New("invalid candidate")
	}
	return nil
}

func TestCaddyActivationVerifiesAndRestoresPreviousBinary(t *testing.T) {
	for _, tc := range []struct{ name, rejected, failedRestart, want, status string }{
		{"success", "", "", "2.11.0", "succeeded"},
		{"invalid config", "2.11.0", "", "2.10.0", "failed"},
		{"failed restart", "", "2.11.0", "2.10.0", "rolled_back"},
		{"failed rollback", "", "all", "2.10.0", "recovery_required"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cfg := testConfig(t)
			m, err := New(cfg)
			if err != nil {
				t.Fatal(err)
			}
			m.state.Task = &Task{Status: "running", Component: "caddy", Version: "2.11.0", Previous: "2.10.0"}
			binary := m.caddyBinary()
			if err := os.Mkdir(filepath.Dir(binary), 0755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(binary, []byte("2.10.0"), 0755); err != nil {
				t.Fatal(err)
			}
			target := filepath.Join(filepath.Dir(binary), ".candidate")
			if err := os.WriteFile(target, []byte("2.11.0"), 0755); err != nil {
				t.Fatal(err)
			}
			service := &caddyServiceFixture{running: "2.10.0", reject: tc.rejected}
			m.run = func(_ context.Context, name string, args ...string) error {
				if name != "/usr/bin/systemctl" || strings.Join(args, " ") != "restart caddy.service" {
					t.Fatal(name, args)
				}
				data, err := os.ReadFile(binary)
				if err != nil {
					t.Fatal(err)
				}
				service.running = ""
				if tc.failedRestart == string(data) || tc.failedRestart == "all" {
					return errors.New("systemd failed")
				}
				service.running = string(data)
				return nil
			}
			m.activateCaddy(context.Background(), service, target, "2.10.0", "2.11.0")
			got, err := os.ReadFile(binary)
			if err != nil || string(got) != tc.want || m.state.Task.Status != tc.status {
				t.Fatalf("got %s %+v %v", got, m.state.Task, err)
			}
			if tc.rejected == "" {
				saved, err := os.ReadFile(binary + ".previous")
				if err != nil || string(saved) != "2.10.0" {
					t.Fatalf("backup: %s %v", saved, err)
				}
			}
			restored, err := New(cfg)
			if err != nil || restored.state.Task.Status != tc.status {
				t.Fatalf("durable receipt: %v", err)
			}
		})
	}
}

func TestCaddyCatalogUsesOfficialStableAsset(t *testing.T) {
	name := "caddy_2.11.0_linux_" + runtime.GOARCH + ".tar.gz"
	release := githubRelease{Tag: "v2.11.0", Assets: []githubAsset{{Name: name, URL: "https://github.com/caddyserver/caddy/releases/download/v2.11.0/" + name, Digest: "sha256:" + strings.Repeat("a", 64), Size: 100}}}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/repos/caddyserver/caddy/releases/latest" || r.Header.Get("Authorization") != "" {
			t.Errorf("unexpected request %s", r.URL.Path)
		}
		_ = json.NewEncoder(w).Encode(release)
	}))
	defer server.Close()
	g := &githubClient{repository: caddyRepository, base: server.URL, client: server.Client()}
	read := func() error { _, _, err := caddyAsset(context.Background(), g, "/releases/latest"); return err }
	if err := read(); err != nil {
		t.Fatal(err)
	}
	release.Prerelease = true
	if read() == nil {
		t.Fatal("accepted preview")
	}
	release.Prerelease = false
	release.Assets[0].URL = "https://example.com/archive"
	if read() == nil {
		t.Fatal("accepted switched download origin")
	}
}

func TestCaddyExtractionRequiresSingleRegularExecutable(t *testing.T) {
	for _, kind := range []byte{tar.TypeReg, tar.TypeSymlink} {
		dir := t.TempDir()
		archive := filepath.Join(dir, "release.tar.gz")
		f, err := os.Create(archive)
		if err != nil {
			t.Fatal(err)
		}
		z := gzip.NewWriter(f)
		tw := tar.NewWriter(z)
		if err := tw.WriteHeader(&tar.Header{Name: "caddy", Typeflag: kind, Size: map[byte]int64{tar.TypeReg: 1}[kind], Mode: 0755}); err != nil {
			t.Fatal(err)
		}
		if kind == tar.TypeReg {
			if _, err = tw.Write([]byte{'C'}); err != nil {
				t.Fatal(err)
			}
		}
		if err := errors.Join(tw.Close(), z.Close(), f.Close()); err != nil {
			t.Fatal(err)
		}
		out, err := os.CreateTemp(dir, "binary-")
		if err != nil {
			t.Fatal(err)
		}
		err = extractCaddy(archive, out)
		out.Close()
		if (err == nil) != (kind == tar.TypeReg) {
			t.Fatalf("type %d: %v", kind, err)
		}
	}
}
