package platformupdate

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func testConfig(t *testing.T) Config {
	t.Helper()
	root := t.TempDir()
	root, err := filepath.EvalSymlinks(root)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(root, "releases"), 0755); err != nil {
		t.Fatal(err)
	}
	return Config{Repository: "owner/repo", Root: root, Socket: filepath.Join(root, "control.sock"), Group: "service", HealthURL: "http://127.0.0.1:8787/api/v1/version", PrepareCommand: "/fixed/prepare"}
}

func fixture(t *testing.T, cfg Config, name, commit string) (string, Version) {
	t.Helper()
	dir := filepath.Join(cfg.Root, "releases", name)
	if err := os.Mkdir(dir, 0755); err != nil {
		t.Fatal(err)
	}
	// Minimal ELF header, sufficient for format/architecture verification. The
	// command runner is injected; tests never execute these fixture programs.
	elf := make([]byte, 64)
	copy(elf, []byte{0x7f, 'E', 'L', 'F', 2, 1, 1})
	binary.LittleEndian.PutUint16(elf[16:], 2)
	binary.LittleEndian.PutUint16(elf[18:], 62)
	binary.LittleEndian.PutUint32(elf[20:], 1)
	binary.LittleEndian.PutUint16(elf[52:], 64)
	files := map[string][]byte{"fuyao-admin": elf, "fuyao-manager-updater": elf, "fuyao-caddy-control": elf, "fuyao-caddy-inventory": elf, "fuyao-caddy-register": elf, "frontend/dist/index.html": []byte("app"), "contracts/openapi/openapi.yaml": []byte("openapi"), "backend/go.mod": []byte("module test")}
	v := Version{Version: "0.7.0", Commit: commit, RunID: 1, Attempt: 1, Branch: "main"}
	m := Manifest{Version: v, Format: 1, Repository: cfg.Repository, Architecture: "linux/amd64", DatabaseSchema: 19, Files: map[string]string{}}
	for rel, raw := range files {
		p := filepath.Join(dir, rel)
		if err := os.MkdirAll(filepath.Dir(p), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, raw, 0644); err != nil {
			t.Fatal(err)
		}
		digest := sha256.Sum256(raw)
		m.Files[rel] = hex.EncodeToString(digest[:])
	}
	if err := atomicJSON(filepath.Join(dir, "release.json"), m); err != nil {
		t.Fatal(err)
	}
	return dir, v
}

func TestReleaseRejectsMutationAndProvenance(t *testing.T) {
	cfg := testConfig(t)
	dir, v := fixture(t, cfg, "one", strings.Repeat("a", 40))
	if _, err := verifyRelease(dir, cfg.Repository, v); err != nil {
		t.Fatal(err)
	}
	info, _ := os.Stat(filepath.Join(dir, "fuyao-admin"))
	if info.Mode().Perm() != 0755 {
		t.Fatal("executable mode was not normalized")
	}
	wrong := v
	wrong.Commit = strings.Repeat("b", 40)
	if _, err := verifyRelease(dir, cfg.Repository, wrong); err == nil {
		t.Fatal("accepted a different commit")
	}
	if err := os.WriteFile(filepath.Join(dir, "frontend/dist/index.html"), []byte("changed"), 0644); err != nil {
		t.Fatal(err)
	}
	if _, err := verifyRelease(dir, cfg.Repository, v); err == nil {
		t.Fatal("accepted mutated file")
	}
}

func TestArchiveRejectsTraversalLinksDuplicatesAndCorruption(t *testing.T) {
	for _, scenario := range []string{"traversal", "link", "duplicate", "corrupt"} {
		t.Run(scenario, func(t *testing.T) {
			var buffer bytes.Buffer
			gz := gzip.NewWriter(&buffer)
			tw := tar.NewWriter(gz)
			h := &tar.Header{Name: "file", Mode: 0644, Size: 4, Typeflag: tar.TypeReg}
			if scenario == "traversal" {
				h.Name = "../outside"
			}
			if scenario == "link" {
				h.Typeflag = tar.TypeSymlink
				h.Linkname = "/etc/passwd"
				h.Size = 0
			}
			if err := tw.WriteHeader(h); err != nil {
				t.Fatal(err)
			}
			if h.Size > 0 {
				_, _ = tw.Write([]byte("data"))
			}
			if scenario == "duplicate" {
				_ = tw.WriteHeader(h)
				_, _ = tw.Write([]byte("data"))
			}
			_ = tw.Close()
			_ = gz.Close()
			raw := buffer.Bytes()
			if scenario == "corrupt" {
				raw[len(raw)-5] ^= 255
			}
			p := filepath.Join(t.TempDir(), "input.gz")
			_ = os.WriteFile(p, raw, 0600)
			if err := extractArchive(p, t.TempDir()); err == nil {
				t.Fatal("accepted invalid archive")
			}
		})
	}
}

func TestFailedActivationRestoresPreviousCommit(t *testing.T) {
	cfg := testConfig(t)
	previous, _ := fixture(t, cfg, "previous", strings.Repeat("a", 40))
	candidate, v := fixture(t, cfg, "candidate", strings.Repeat("b", 40))
	if err := os.Symlink(previous, filepath.Join(cfg.Root, "current")); err != nil {
		t.Fatal(err)
	}
	m, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	m.state.Task = &Task{ID: "original-task", Status: "running", Phase: "accepted", Commit: v.Commit, Previous: previous}
	m.run = func(context.Context, string, ...string) error { return nil }
	checked := []string{}
	m.health = func(_ context.Context, commit string) error {
		checked = append(checked, commit)
		if commit == v.Commit {
			return errors.New("candidate unhealthy")
		}
		return nil
	}
	m.deploy(v, true, candidate)
	current, _ := m.currentPath()
	if current != previous {
		t.Fatalf("current=%s", current)
	}
	status := m.Info()
	if status.Task.Status != "rolled_back" || len(checked) != 2 || checked[1] != strings.Repeat("a", 40) {
		t.Fatalf("not verified rollback: %+v %v", status.Task, checked)
	}
	reloaded, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Info().Task.ID != "original-task" || reloaded.Info().Task.Status != "rolled_back" {
		t.Fatal("task receipt lost after restart")
	}
}

func TestRecoverInterruptedSwitchWithoutResubmitting(t *testing.T) {
	cfg := testConfig(t)
	previous, _ := fixture(t, cfg, "previous", strings.Repeat("a", 40))
	candidate, v := fixture(t, cfg, "candidate", strings.Repeat("b", 40))
	_ = os.Symlink(candidate, filepath.Join(cfg.Root, "current"))
	_ = os.Mkdir(filepath.Join(cfg.Root, "update"), 0700)
	m := &Manager{cfg: cfg, state: diskState{Channel: "main", Task: &Task{ID: "interrupted", Status: "running", Phase: "switching", Commit: v.Commit, Previous: previous, Candidate: candidate}}}
	commands := []string{}
	m.run = func(_ context.Context, name string, args ...string) error {
		commands = append(commands, name+" "+strings.Join(args, " "))
		return nil
	}
	m.health = func(context.Context, string) error { return nil }
	if err := m.recover(); err != nil {
		t.Fatal(err)
	}
	current, _ := m.currentPath()
	if current != previous || m.state.Task.Status != "rolled_back" || len(commands) != 2 {
		t.Fatal("did not recover only the original switch", commands)
	}
}

// waitForTask polls a task started by Action until it leaves running.
func waitForTask(t *testing.T, m *Manager) *Task {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if task := m.Info().Task; task != nil && task.Status != "running" {
			return task
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("update task did not finish")
	return nil
}

func TestConsoleSwitchRunsNoServiceCommandAndRollsBack(t *testing.T) {
	cfg := testConfig(t)
	previous, _ := fixture(t, cfg, "previous", strings.Repeat("a", 40))
	candidate, v := fixture(t, cfg, "candidate", strings.Repeat("b", 40))
	if err := os.Symlink(previous, filepath.Join(cfg.Root, "current")); err != nil {
		t.Fatal(err)
	}
	m, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if m.Info().Frontend != nil {
		t.Fatal("an installation without a console pointer reported a managed console")
	}
	m.versions = []Version{v}
	if err = m.Action(t.Context(), Action{Action: actionUpdateFrontend}); err == nil || !strings.Contains(err.Error(), "console pointer is not configured") {
		t.Fatalf("console update without pointer was not rejected: %v", err)
	}
	commands := []string{}
	m.run = func(_ context.Context, name string, args ...string) error {
		commands = append(commands, name+" "+strings.Join(args, " "))
		return nil
	}
	m.health = func(context.Context, string) error { return nil }
	restarts := 0
	m.SetRestart(func() { restarts++ })
	// A full deploy creates the pointer; its success path needs no network.
	m.state.Task = &Task{ID: "full", Status: "running", Phase: "accepted", Commit: v.Commit, Previous: previous}
	m.deploy(v, true, candidate)
	if task := m.Info().Task; task.Status != "succeeded" {
		t.Fatalf("deploy did not succeed: %+v", task)
	}
	if link, _ := os.Readlink(filepath.Join(cfg.Root, "ui", "current")); link != filepath.Join(candidate, "frontend", "dist") {
		t.Fatalf("console pointer=%s", link)
	}
	if state := m.Info().Frontend; state == nil || !state.Managed || state.Current.Commit != v.Commit {
		t.Fatalf("console state not reported: %+v", state)
	}

	// The console-only update re-points the console without touching the service.
	// From here on the service must not be touched: no command, no restart.
	commands = nil
	if err = m.Action(t.Context(), Action{Action: actionUpdateFrontend}); err == nil || !strings.Contains(err.Error(), "already active") {
		t.Fatalf("re-applying the active console was not rejected: %v", err)
	}
	if current, _ := m.currentPath(); current != candidate {
		t.Fatalf("service release moved: %s", current)
	}
	if err = m.Action(t.Context(), Action{Action: actionUpdateFrontend, RunID: v.RunID + 1, Commit: v.Commit}); err == nil || !strings.Contains(err.Error(), "checked console build changed") {
		t.Fatalf("changed console target was not rejected: %v", err)
	}
	older := v
	older.Commit = strings.Repeat("a", 40)
	older.Version = "0.6.0"
	m.versions = []Version{older}
	if err = m.Action(t.Context(), Action{Action: actionUpdateFrontend}); err == nil || !strings.Contains(err.Error(), "no newer console version") {
		t.Fatalf("older console was accepted: %v", err)
	}
	m.versions = []Version{}
	if err = m.Action(t.Context(), Action{Action: actionRollbackFrontend}); err != nil {
		t.Fatal(err)
	}
	if task := waitForTask(t, m); task.Status != "succeeded" || task.Component != "frontend" {
		t.Fatalf("console rollback did not succeed: %+v", task)
	}
	if link, _ := os.Readlink(filepath.Join(cfg.Root, "ui", "current")); link != filepath.Join(previous, "frontend", "dist") {
		t.Fatalf("console pointer after rollback=%s", link)
	}
	if link, _ := os.Readlink(filepath.Join(cfg.Root, "ui", "previous")); link != filepath.Join(candidate, "frontend", "dist") {
		t.Fatalf("previous console link=%s", link)
	}
	if current, _ := m.currentPath(); current != candidate || restarts != 1 || len(commands) != 0 {
		t.Fatalf("console rollback touched the service: current=%s restarts=%d commands=%v", current, restarts, commands)
	}
	if state := m.Info().Frontend; state == nil || state.Current.Commit != older.Commit || state.Previous == nil || state.Previous.Commit != v.Commit {
		t.Fatalf("console state after rollback: %+v", state)
	}
	reloaded, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Info().Frontend == nil || reloaded.Info().Frontend.Previous == nil {
		t.Fatal("console pointers lost after restart")
	}
	// Rolling back again returns to the release just left.
	if err = reloaded.Action(t.Context(), Action{Action: actionRollbackFrontend}); err != nil {
		t.Fatal(err)
	}
	if task := waitForTask(t, reloaded); task.Status != "succeeded" {
		t.Fatalf("console roll forward failed: %+v", task)
	}
	if link, _ := os.Readlink(filepath.Join(cfg.Root, "ui", "current")); link != filepath.Join(candidate, "frontend", "dist") {
		t.Fatalf("console pointer after roll forward=%s", link)
	}
	if _, err := os.Lstat(filepath.Join(cfg.Root, "ui", "previous.tmp")); !os.IsNotExist(err) {
		t.Fatal("console switch left a temporary link behind")
	}
}

func TestConsoleRecoveryNeverTouchesTheService(t *testing.T) {
	cfg := testConfig(t)
	previous, _ := fixture(t, cfg, "previous", strings.Repeat("a", 40))
	candidate, v := fixture(t, cfg, "candidate", strings.Repeat("b", 40))
	_ = os.Symlink(previous, filepath.Join(cfg.Root, "current"))
	_ = os.MkdirAll(filepath.Join(cfg.Root, "ui"), 0755)
	if err := os.Symlink(filepath.Join(previous, "frontend", "dist"), filepath.Join(cfg.Root, "ui", "current")); err != nil {
		t.Fatal(err)
	}
	_ = os.Mkdir(filepath.Join(cfg.Root, "update"), 0700)
	m := &Manager{cfg: cfg, state: diskState{Channel: "main", Task: &Task{ID: "interrupted", Status: "running", Phase: "switching", Component: "frontend", Commit: v.Commit, Candidate: candidate}}}
	commands := []string{}
	m.run = func(_ context.Context, name string, args ...string) error {
		commands = append(commands, name)
		return errors.New("the service must not be touched")
	}
	if err := m.recover(); err != nil || m.state.Task.Status != "failed" || len(commands) != 0 {
		t.Fatalf("interrupted console switch not reported: %v %+v %v", err, m.state.Task, commands)
	}
	// Once the rename landed the task is complete, whatever the interruption.
	if err := os.Remove(filepath.Join(cfg.Root, "ui", "current")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(candidate, "frontend", "dist"), filepath.Join(cfg.Root, "ui", "current")); err != nil {
		t.Fatal(err)
	}
	m.state.Task = &Task{ID: "landed", Status: "running", Phase: "switching", Component: "frontend", Commit: v.Commit, Candidate: candidate}
	if err := m.recover(); err != nil || m.state.Task.Status != "succeeded" || len(commands) != 0 {
		t.Fatalf("landed console switch not confirmed: %v %+v %v", err, m.state.Task, commands)
	}
}

func TestAdmissionPinsAndOperationExclusion(t *testing.T) {
	cfg := testConfig(t)
	m, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	on := true
	if err = m.Action(t.Context(), Action{Action: "pin", On: &on}); err != nil {
		t.Fatal(err)
	}
	if err = m.Action(t.Context(), Action{Action: "update"}); err == nil {
		t.Fatal("pin bypass")
	}
	m.op.Lock()
	if err = m.Action(t.Context(), Action{Action: "channel", Channel: "dev"}); err == nil {
		t.Fatal("source changed during deployment")
	}
	m.op.Unlock()
	if err = m.Action(t.Context(), Action{Action: "token", Token: func() *string { s := "secret\nheader"; return &s }()}); err == nil {
		t.Fatal("accepted multiline token")
	}
	if m.Info().Channel != "main" {
		t.Fatal("channel changed")
	}
}

func TestPreviousReleaseWithDifferentSchemaIsNotOffered(t *testing.T) {
	cfg := testConfig(t)
	previous, _ := fixture(t, cfg, "previous", strings.Repeat("a", 40))
	current, _ := fixture(t, cfg, "current", strings.Repeat("b", 40))
	manifest, err := readManifest(current)
	if err != nil {
		t.Fatal(err)
	}
	manifest.DatabaseSchema++
	if err := atomicJSON(filepath.Join(current, "release.json"), manifest); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(current, filepath.Join(cfg.Root, "current")); err != nil {
		t.Fatal(err)
	}
	m, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	m.state.Previous = previous
	if m.Info().Previous != nil {
		t.Fatal("incompatible previous version was offered")
	}
	if err := m.Action(t.Context(), Action{Action: "rollback"}); err == nil || !strings.Contains(err.Error(), "incompatible database schema") {
		t.Fatalf("rollback was not rejected: %v", err)
	}
}

func TestGitHubCatalogExcludesForkPRAndFailedRuns(t *testing.T) {
	runs := []workflowRun{}
	for _, event := range []string{"push", "pull_request", "workflow_dispatch"} {
		runs = append(runs, workflowRun{ID: 1, Attempt: 1, Commit: strings.Repeat("a", 40), Branch: "main", Event: event, Conclusion: "success", Path: ".github/workflows/ci.yml", Repository: struct {
			Name string `json:"full_name"`
		}{"owner/repo"}})
	}
	fork := runs[0]
	fork.Repository.Name = "attacker/repo"
	runs = append(runs, fork)
	failed := runs[0]
	failed.Conclusion = "failure"
	runs = append(runs, failed)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/repos/owner/repo/releases" {
			_ = json.NewEncoder(w).Encode([]map[string]any{{
				"tag_name": "build-1-1", "name": "27.2.10 · main · aaaaaaaa", "body": "Build: 1A9123\nCI details", "assets": []map[string]string{{"name": archiveName}},
			}})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"workflow_runs": runs})
	}))
	defer server.Close()
	g := newGitHub("owner/repo", "")
	g.base = server.URL
	versions, err := g.versions(t.Context(), "main")
	if err != nil {
		t.Fatal(err)
	}
	if len(versions) != 2 || versions[0].Version != "27.2.10" || versions[0].BuildNumber != "1A9123" {
		t.Fatalf("accepted untrusted runs: %d", len(versions))
	}
}

func TestUpdateHandlerRejectsExtraJSONAndUnknownCommands(t *testing.T) {
	m, err := New(testConfig(t))
	if err != nil {
		t.Fatal(err)
	}
	for _, body := range []string{`{"action":"pin","on":true} {}`, `{"action":"shell","command":"id"}`, `{"action":"shell"}`} {
		r := httptest.NewRequest("POST", "/action", strings.NewReader(body))
		w := httptest.NewRecorder()
		m.Handler().ServeHTTP(w, r)
		if w.Code < 400 {
			t.Fatal("accepted invalid command", body)
		}
	}
}

func TestProductVersionUpdateOrder(t *testing.T) {
	for input, want := range map[string]string{
		"27.0.0": "27", "27.1.0": "27.1", "27.0.1": "27.0.1", "27.0.0-rc.1+2.0": "27.0.0-rc.1+2.0",
	} {
		if got := displayProductVersion(input); got != want {
			t.Errorf("display %s = %s, want %s", input, got, want)
		}
	}
	if !newerProductVersion("27.2.10", "27.2.9") ||
		!newerProductVersion("27.2.10-beta.11+1A123", "27.2.10-beta.2") ||
		!newerProductVersion("27.2.10", "27.2.10-beta.11") ||
		newerProductVersion("27.2.10+123", "27.2.10+122") ||
		newerProductVersion("28.0", "27.2.10") ||
		newerProductVersion("28.0.0-rc.01", "27.2.10") ||
		newerProductVersion("27.2.10", "27.2.10") ||
		newerProductVersion("27.2.9", "27.2.10") ||
		newerProductVersion("", "27.2.10") ||
		newerProductVersion("27.2.10", "") {
		t.Fatal("automatic updates must compare known numeric application versions")
	}
}
