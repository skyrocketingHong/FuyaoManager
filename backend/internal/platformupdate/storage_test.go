package platformupdate

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
)

func storageFixture(t *testing.T) (*Manager, []string) {
	t.Helper()
	cfg := testConfig(t)
	cfg.Storage.Releases = true
	var dirs []string
	for _, digit := range []string{"a", "b", "c", "d", "e", "f", "1"} {
		commit := strings.Repeat(digit, 40)
		dir, _ := fixture(t, cfg, "build-1-1-"+commit[:12], commit)
		dirs = append(dirs, dir)
	}
	if err := os.Mkdir(filepath.Join(cfg.Root, "ui"), 0755); err != nil {
		t.Fatal(err)
	}
	for link, target := range map[string]string{"current": dirs[0], "ui/current": filepath.Join(dirs[2], "frontend/dist"), "ui/previous": filepath.Join(dirs[3], "frontend/dist")} {
		if err := os.Symlink(target, filepath.Join(cfg.Root, link)); err != nil {
			t.Fatal(err)
		}
	}
	m, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	m.state.Previous = dirs[1]
	return m, dirs
}

func TestReleaseCleanupVerifiesWholeSelectionAndPreservesEveryPointer(t *testing.T) {
	m, dirs := storageFixture(t)
	ctx := t.Context()
	req := StorageRequest{Kind: StorageReleases, References: []string{ReleaseReference(filepath.Join(dirs[4], "frontend"))}}
	view, err := m.storage(ctx, req, false)
	if err != nil {
		t.Fatal(err)
	}
	ids := map[string]string{}
	for _, item := range view.Items {
		ids[item.dir] = item.ID
	}
	if len(ids) != 7 {
		t.Fatal(ids)
	}
	for i, want := range []string{"current", "previous", "console", "previousConsole", "dependency", "", ""} {
		idx := slices.IndexFunc(view.Items, func(item StorageItem) bool { return item.dir == dirs[i] })
		if idx < 0 || view.Items[idx].Protected != want {
			t.Fatalf("missing protection %d: %#v", i, view.Items)
		}
	}
	req.Revision = view.Revision
	for _, second := range []string{ids[dirs[0]], ids[dirs[1]], ids[dirs[2]], ids[dirs[3]], ids[dirs[4]], ids[dirs[5]], "../other"} {
		req.IDs = []string{ids[dirs[5]], second}
		if _, err = m.storage(ctx, req, true); !errors.Is(err, errStorageChanged) {
			t.Fatalf("unsafe selection: %v", err)
		}
		if _, err = os.Stat(dirs[5]); err != nil {
			t.Fatal("first entry deleted before validation finished")
		}
	}
	req.IDs = []string{ids[dirs[5]], ids[dirs[6]]}
	if err = os.WriteFile(filepath.Join(dirs[6], "frontend/dist/index.html"), []byte("bad"), 0644); err != nil {
		t.Fatal(err)
	}
	if _, err = m.storage(ctx, req, true); !errors.Is(err, errStorageChanged) {
		t.Fatal("tampered package accepted", err)
	}
	if _, err = os.Stat(dirs[5]); err != nil {
		t.Fatal("partial deletion on invalid digest")
	}
	if err = os.WriteFile(filepath.Join(dirs[6], "frontend/dist/index.html"), []byte("app"), 0644); err != nil {
		t.Fatal(err)
	}
	m.op.Lock()
	if _, err = m.storage(ctx, req, true); !errors.Is(err, errStorageChanged) {
		t.Fatal("update lock was bypassed")
	}
	m.op.Unlock()
	m.state.Task = &Task{Status: "recovery_required"}
	if _, err = m.storage(ctx, req, true); !errors.Is(err, errStorageChanged) {
		t.Fatal("uncertain task was ignored")
	}
	m.state.Task = nil
	got, err := m.storage(ctx, req, true)
	if err != nil || got.Last == nil || got.Last.CompletedAt == "" || !slices.Equal(got.Last.Removed, req.IDs) || len(got.Items) != 5 {
		t.Fatalf("cleanup: %+v %v", got, err)
	}
	for i, dir := range dirs {
		_, err := os.Stat(dir)
		if (i < 5 && err != nil) || (i >= 5 && !os.IsNotExist(err)) {
			t.Fatalf("incorrect state %d: %v", i, err)
		}
	}
	if _, err = m.storage(ctx, req, true); !errors.Is(err, errStorageChanged) {
		t.Fatal("stale request reapplied")
	}
	readback, err := m.storage(ctx, StorageRequest{Kind: StorageReleases, References: req.References}, false)
	if err != nil || readback.Last == nil || !slices.Equal(readback.Last.Removed, req.IDs) {
		t.Fatal("lost receipt", err)
	}
}

func TestReleaseCleanupStopsOnChangedConsoleOrSymlink(t *testing.T) {
	m, dirs := storageFixture(t)
	req := StorageRequest{Kind: StorageReleases}
	view, err := m.storage(t.Context(), req, false)
	if err != nil {
		t.Fatal(err)
	}
	req.Revision = view.Revision
	for _, item := range view.Items {
		if item.dir == dirs[5] {
			req.IDs = []string{item.ID}
		}
	}
	if err := replaceLink(m.consoleCurrent(), filepath.Join(dirs[5], "frontend/dist"), m.consoleCurrent()+"-tmp"); err != nil {
		t.Fatal(err)
	}
	if _, err := m.storage(t.Context(), req, true); !errors.Is(err, errStorageChanged) {
		t.Fatal("current console deleted")
	}
	if err := os.Symlink(dirs[1], filepath.Join(dirs[6], "escape")); err != nil {
		t.Fatal(err)
	}
	view, err = m.storage(t.Context(), req, false)
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range view.Items {
		if item.dir == dirs[6] && item.Protected != "unmanaged" {
			t.Fatal("unverified tree became removable")
		}
	}
}

func TestDockerInventoryUsesAllContainersAndNoForce(t *testing.T) {
	dir, err := os.MkdirTemp("/tmp", "manager-storage-")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	socket := filepath.Join(dir, "docker.sock")
	listener, err := net.Listen("unix", socket)
	if err != nil {
		t.Fatal(err)
	}
	image := func(digit string, tags ...string) imageSummary {
		return imageSummary{ID: "sha256:" + strings.Repeat(digit, 64), RepoTags: tags, Size: 300}
	}
	images := []imageSummary{image("1", "public/test:old"), image("2", "public/test:stopped"), image("3", "outside/test:old"), image("4", "public/test:rollback"), image("5", "public/test:one", "public/test:two"), image("6")}
	var busy atomic.Bool
	var deletes atomic.Int32
	server := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var response any
		switch r.Method + " " + r.URL.RequestURI() {
		case "GET /version":
			response = map[string]string{"ApiVersion": "1.48"}
		case "GET /v1.48/images/json?all=1":
			response = images
		case "GET /v1.48/containers/json?all=1":
			refs := []map[string]string{{"ImageID": images[1].ID, "State": "exited"}}
			if busy.Load() {
				refs = append(refs, map[string]string{"ImageID": images[0].ID, "State": "created"})
			}
			response = refs
		case "DELETE /v1.48/images/" + images[0].ID + "?force=false&noprune=true":
			deletes.Add(1)
			response = []map[string]string{{"Deleted": images[0].ID}}
		default:
			t.Errorf("unexpected engine operation %s %s", r.Method, r.URL.RequestURI())
			w.WriteHeader(400)
			return
		}
		_ = json.NewEncoder(w).Encode(response)
	})}
	go func() { _ = server.Serve(listener) }()
	t.Cleanup(func() { _ = server.Close() })
	policy := StoragePolicy{DockerRepositories: []string{"public/test"}, KeepImages: []string{"public/test:rollback"}}
	d := localDocker{client: Client(socket)}
	defer d.client.CloseIdleConnections()
	ctx := context.Background()
	items, err := d.inventory(ctx, policy)
	if err != nil || len(items) != 6 {
		t.Fatal(items, err)
	}
	for i, why := range []string{"", "container", "policy", "reserved", "shared", "shared"} {
		if items[i].Protected != why {
			t.Fatalf("item %d: %#v", i, items[i])
		}
	}
	busy.Store(true)
	if err := d.remove(ctx, policy, items[0]); !errors.Is(err, errStorageChanged) || deletes.Load() != 0 {
		t.Fatal("race with container creation", err)
	}
	busy.Store(false)
	if err := d.remove(ctx, policy, items[0]); err != nil || deletes.Load() != 1 {
		t.Fatal(err, deletes.Load())
	}
}

func TestBackupTotalsExcludeExternalTargetsAndNeverEnterCleanup(t *testing.T) {
	m, _ := storageFixture(t)
	base := filepath.Join(m.cfg.Root, "backups")
	if err := os.Mkdir(base, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(base, "backup"), []byte("saved"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(m.cfg.Root, "releases"), filepath.Join(base, "outside")); err != nil {
		t.Fatal(err)
	}
	view, err := m.storage(t.Context(), StorageRequest{Kind: StorageReleases}, false)
	if err != nil || view.BackupBytes == nil || *view.BackupBytes != 5 || len(view.Items) != 7 {
		t.Fatal("unexpected storage accounting", view.BackupBytes, err)
	}
}
