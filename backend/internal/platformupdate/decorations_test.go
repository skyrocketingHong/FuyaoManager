package platformupdate

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/ui"
)

type decorationTransport func(*http.Request) (*http.Response, error)

func (f decorationTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func browserFixture(t *testing.T, version, variant string) []byte {
	t.Helper()
	files := map[string]string{"index.js": "export {};", "runtime/index.js": "export {};", "style.css": "body{}"}
	if variant == "different" {
		files["style.css"] = "html{}"
	}
	manifest := decorationManifest{decorationPointer{decorationContract, version}, map[string]string{}}
	for name, contents := range files {
		manifest.Files[name] = digestOf([]byte(contents))
	}
	switch variant {
	case "wrong-version":
		manifest.Version = "1.2.3"
	case "digest":
		files["index.js"] = "modified"
	case "missing":
		delete(files, "style.css")
	case "unlisted":
		files["extra.js"] = "unexpected"
	case "traversal":
		files["../outside.js"] = "unexpected"
	}
	data, err := json.Marshal(manifest)
	if err != nil {
		t.Fatal(err)
	}
	files["release.json"] = string(data)
	var buffer bytes.Buffer
	gz := gzip.NewWriter(&buffer)
	archive := tar.NewWriter(gz)
	if err := archive.WriteHeader(&tar.Header{Name: version + "/", Typeflag: tar.TypeDir}); err != nil {
		t.Fatal(err)
	}
	for name, contents := range files {
		header := &tar.Header{Name: version + "/" + name, Typeflag: tar.TypeReg, Size: int64(len(contents))}
		if err := archive.WriteHeader(header); err != nil {
			t.Fatal(err)
		}
		if _, err := archive.Write([]byte(contents)); err != nil {
			t.Fatal(err)
		}
	}
	if err := archive.Close(); err != nil {
		t.Fatal(err)
	}
	if err := gz.Close(); err != nil {
		t.Fatal(err)
	}
	if variant == "tail" {
		buffer.WriteString("unexpected")
	}
	return buffer.Bytes()
}

func decorationManager(t *testing.T) *Manager {
	t.Helper()
	cfg := testConfig(t)
	cfg.Decorations = true
	m, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(m.decorationsDir(), "versions"), 0755); err != nil {
		t.Fatal(err)
	}
	serve := ui.HandlerWithDecorations(http.NotFoundHandler(), t.TempDir(), m.decorationsDir())
	m.decorationHTTP.Transport = decorationTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "127.0.0.1:8787" {
			return nil, errors.New("unexpected verification host")
		}
		w := httptest.NewRecorder()
		serve.ServeHTTP(w, r)
		return w.Result(), nil
	})
	return m
}

func mockDecorationSource(m *Manager, version string, archive []byte, variant string) {
	name := "fuyao-decorations-browser-" + version + ".tgz"
	base := "https://github.com/" + decorationRepository + "/releases/"
	asset := githubAsset{Name: name, URL: base + "download/v" + version + "/" + name, Size: int64(len(archive)), Digest: "sha256:" + digestOf(archive)}
	release := githubRelease{Tag: "v" + version, URL: base + "tag/v" + version, Assets: []githubAsset{asset}}
	switch variant {
	case "draft":
		release.Draft = true
	case "prerelease":
		release.Prerelease = true
	case "redirect":
		release.Assets[0].URL = "https://example.invalid/package"
	case "bad-digest":
		release.Assets[0].Digest = "sha256:" + strings.Repeat("z", 64)
	case "other-repository":
		release.URL = "https://github.com/owner/repo/releases/tag/v" + version
	case "corrupt":
		archive = append(append([]byte{}, archive...), 1)
	}
	m.decorationSource.client.Transport = decorationTransport(func(r *http.Request) (*http.Response, error) {
		if r.Header.Get("Authorization") != "" {
			return nil, errors.New("unexpected credentials")
		}
		api := "https://api.github.com/repos/" + decorationRepository + "/releases/"
		w := httptest.NewRecorder()
		switch r.URL.String() {
		case api + "latest", api + "tags/v" + version:
			_ = json.NewEncoder(w).Encode(release)
		case asset.URL:
			_, _ = w.Write(archive)
		default:
			return nil, errors.New("unexpected decoration source")
		}
		return w.Result(), nil
	})
}

func TestDecorationUpdateRollsBackWithoutLosingOpenTabs(t *testing.T) {
	m := decorationManager(t)
	run := func(a Action, status string) {
		t.Helper()
		if err := m.Action(t.Context(), a); err != nil {
			t.Fatal(err)
		}
		if task := waitForTask(t, m); task.Status != status || task.Component != "decorations" {
			t.Fatalf("unexpected task: %+v", task)
		}
	}
	for _, version := range []string{"27.4.1", "27.4.2"} {
		before := m.Info().Decorations.Current
		mockDecorationSource(m, version, browserFixture(t, version, ""), "")
		if err := m.Action(t.Context(), Action{Action: "check-decorations"}); err != nil {
			t.Fatal(err)
		}
		if got := m.Info().Decorations; got.Latest != version || got.Current != before || got.CheckedAt == "" {
			t.Fatalf("check: %+v", got)
		}
		run(Action{Action: "update-decorations", CurrentVersion: before, Version: version}, "succeeded")
		if got := m.Info().Decorations; got.Current != version || !got.CanRollback || got.Previous != before {
			t.Fatalf("update: %+v", got)
		}
		if before == "" {
			run(Action{Action: "rollback-decorations", CurrentVersion: version}, "succeeded")
			if active, err := m.currentDecoration(); err != nil || active != "" {
				t.Fatalf("bundled rollback: %q %v", active, err)
			}
			run(Action{Action: "update-decorations", Version: version}, "succeeded")
		}
	}
	restored, err := New(m.cfg)
	if err != nil {
		t.Fatal(err)
	}
	restored.decorationHTTP = m.decorationHTTP
	m = restored
	run(Action{Action: "rollback-decorations", CurrentVersion: "27.4.2", Version: "27.4.1"}, "succeeded")
	if m.Info().Decorations.Current != "27.4.1" {
		t.Fatal("rollback did not reactivate previous version")
	}
	if _, err := m.inspectDecoration("27.4.2"); err != nil {
		t.Fatal("existing tabs lost their files", err)
	}
	if err := os.WriteFile(filepath.Join(m.decorationsDir(), "versions", "27.4.2", "index.js"), []byte("tampered"), 0644); err != nil {
		t.Fatal(err)
	}
	run(Action{Action: "rollback-decorations", CurrentVersion: "27.4.1", Version: "27.4.2"}, "failed")
	if m.Info().Decorations.Current != "27.4.1" {
		t.Fatal("activated tampered version")
	}
}

func TestDecorationArchiveAndReleaseIdentity(t *testing.T) {
	m := decorationManager(t)
	const version = "27.4.1"
	for _, variant := range []string{"wrong-version", "digest", "missing", "unlisted", "traversal", "tail", "", "different"} {
		archive := filepath.Join(t.TempDir(), "browser.tgz")
		if err := os.WriteFile(archive, browserFixture(t, version, variant), 0600); err != nil {
			t.Fatal(err)
		}
		err := m.installDecoration(archive, version)
		if (err == nil) != (variant == "") {
			t.Fatalf("archive %q: %v", variant, err)
		}
	}
	for _, variant := range []string{"draft", "prerelease", "redirect", "bad-digest", "other-repository"} {
		mockDecorationSource(m, version, browserFixture(t, version, ""), variant)
		if err := m.Action(t.Context(), Action{Action: "check-decorations"}); err == nil {
			t.Fatalf("accepted release: %s", variant)
		}
	}
	if err := os.Chmod(filepath.Join(m.decorationsDir(), "versions"), 0777); err != nil {
		t.Fatal(err)
	}
	if m.Info().Decorations != nil {
		t.Fatal("managed insecure directory")
	}
}

func TestDecorationCandidatePinAndFailedActivation(t *testing.T) {
	m := decorationManager(t)
	check := Action{Action: "check-decorations"}
	update := Action{Action: "update-decorations", Version: "27.4.1"}
	archive := browserFixture(t, update.Version, "")
	if m.Action(t.Context(), update) == nil {
		t.Fatal("accepted unchecked release")
	}
	mockDecorationSource(m, update.Version, archive, "")
	if err := m.Action(t.Context(), check); err != nil {
		t.Fatal(err)
	}
	for _, invalid := range []Action{
		{Action: update.Action, Version: "../bad"},
		{Action: update.Action, Version: update.Version, CurrentVersion: "27.0.0"},
		{Action: "rollback-decorations", Version: "27.4.1"},
	} {
		if m.Action(t.Context(), invalid) == nil {
			t.Fatalf("accepted invalid action %+v", invalid)
		}
	}
	pinned := true
	if err := m.Action(t.Context(), Action{Action: "pin", On: &pinned}); err != nil {
		t.Fatal(err)
	}
	if m.Action(t.Context(), update) == nil {
		t.Fatal("changed a pinned version")
	}
	pinned = false
	if err := m.Action(t.Context(), Action{Action: "pin", On: &pinned}); err != nil {
		t.Fatal(err)
	}
	for _, variant := range []string{"different", "corrupt"} {
		mockDecorationSource(m, update.Version, browserFixture(t, update.Version, variant), variant)
		if err := m.Action(t.Context(), update); err != nil {
			t.Fatal(err)
		}
		if task := waitForTask(t, m); task.Status != "failed" || m.Info().Decorations.Current != "" {
			t.Fatalf("accepted changed asset %+v", task)
		}
	}
	mockDecorationSource(m, update.Version, archive, "")
	normal := m.decorationHTTP.Transport
	m.decorationHTTP.Transport = decorationTransport(func(r *http.Request) (*http.Response, error) {
		if strings.HasSuffix(r.URL.Path, "/runtime/index.js") {
			return nil, errors.New("service unavailable")
		}
		return normal.RoundTrip(r)
	})
	if err := m.Action(t.Context(), update); err != nil {
		t.Fatal(err)
	}
	if task := waitForTask(t, m); task.Status != "rolled_back" || m.Info().Decorations.Current != "" {
		t.Fatalf("bad rollback %+v", task)
	}
}

func TestInterruptedDecorationSwitchNeedsServingVerification(t *testing.T) {
	m := decorationManager(t)
	const version = "27.4.1"
	archive := browserFixture(t, version, "")
	name := filepath.Join(t.TempDir(), "release.tgz")
	if err := os.WriteFile(name, archive, 0600); err != nil {
		t.Fatal(err)
	}
	if err := m.installDecoration(name, version); err != nil {
		t.Fatal(err)
	}
	m.state.Task = &Task{ID: "original", Component: "decorations", Status: "running", Phase: "switching", Version: version}
	if err := m.saveLocked(); err != nil {
		t.Fatal(err)
	}
	if err := m.switchDecoration("", version); err != nil {
		t.Fatal(err)
	}
	restarted, err := New(m.cfg)
	if err != nil {
		t.Fatal(err)
	}
	if task := restarted.Info().Task; task.ID != "original" || task.Status != "recovery_required" {
		t.Fatalf("unverified switch: %+v", task)
	}
	restarted.decorationHTTP = m.decorationHTTP
	mockDecorationSource(restarted, version, archive, "")
	if err := restarted.Action(t.Context(), Action{Action: "check-decorations"}); err != nil {
		t.Fatal(err)
	}
	status := restarted.Info()
	if status.Task.Status != "succeeded" || status.Task.ID != "original" || !status.Decorations.CanRollback || status.Decorations.Current != version {
		t.Fatalf("missing original task receipt: %+v", status)
	}
}
