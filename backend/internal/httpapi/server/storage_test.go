package server

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/db"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/platformupdate"
)

func TestStorageRoutePermissionsAndReceipts(t *testing.T) {
	dir, err := os.MkdirTemp("/tmp", "manager-updater-")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	socket := filepath.Join(dir, "updater.sock")
	listener, err := net.Listen("unix", socket)
	if err != nil {
		t.Fatal(err)
	}
	id := strings.Repeat("a", 64)
	var requests atomic.Int32
	srv := http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		var req platformupdate.StorageRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || r.Method != "POST" {
			t.Error("invalid supervisor request", err)
			return
		}
		result := platformupdate.StorageView{Enabled: true, Revision: id, Items: []platformupdate.StorageItem{}}
		switch r.URL.Path {
		case "/storage/remove":
			if req.Revision != id {
				w.WriteHeader(409)
				return
			}
			if req.Kind == "images" { // a reply without a receipt must never be reported as success
				_ = json.NewEncoder(w).Encode(result)
				return
			}
			result.Revision = strings.Repeat("b", 64)
			result.Last = &platformupdate.StorageReceipt{Selected: req.IDs, Removed: req.IDs, Failed: []string{}, CompletedAt: time.Now().UTC().Format(time.RFC3339)}
		case "/storage/list":
			if len(req.IDs) > 0 {
				t.Error("listing attempted to delete items")
			}
		default:
			t.Errorf("unexpected operation %s", r.URL.Path)
		}
		_ = json.NewEncoder(w).Encode(result)
	})}
	go func() { _ = srv.Serve(listener) }()
	t.Cleanup(func() { _ = srv.Close() })
	env := setupApply(t, func(ctx context.Context, env *testEnv) {
		if _, err := db.ApplyMigrations(ctx, env.pool); err != nil {
			t.Fatal(err)
		}
		env.mutateConfig = func(c *Config) { c.UpdaterSocket = socket }
	})
	owner, admin := adminClient(env)
	_, token, csrf := env.createUserSession("storage-member")
	restricted, restrictedCSRF, _, err := env.store.Sessions.CreateWithKind(t.Context(), owner.ID, model.SessionKindRestricted, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	paths := hostAPI + "/storage/"
	payload := map[string]any{"ids": []string{id}}
	for _, kind := range []string{"images", "releases"} {
		for _, method := range []string{"GET", "POST"} {
			adminRequest(t, env.newClient(), method, paths+kind, nil, 401)
			adminRequest(t, env.clientFor(token, csrf), method, paths+kind, nil, 403)
			adminRequest(t, env.clientFor(restricted, restrictedCSRF), method, paths+kind, nil, 403)
		}
		adminRequest(t, env.clientFor(admin.token, ""), "POST", paths+kind, payload, 403)
		adminRequest(t, admin, "POST", paths+kind, payload, 428)
		caddyRequest(t, admin, "POST", paths+kind, payload, "*", 412)
	}
	adminRequest(t, admin, "GET", paths+"other", nil, 400)
	if requests.Load() != 0 {
		t.Fatal("untrusted operation reached the updater")
	}
	h, _ := adminRequest(t, admin, "GET", paths+"releases", nil, 200)
	tag := h.Get("ETag")
	caddyRequest(t, admin, "POST", paths+"releases", map[string]any{"ids": []string{id, id}}, tag, 400)
	caddyRequest(t, admin, "POST", paths+"releases", map[string]any{"ids": []string{"../path"}}, tag, 400)
	caddyRequest(t, admin, "POST", paths+"releases", payload, tag, 200)
	caddyRequest(t, admin, "POST", paths+"images", map[string]any{"ids": []string{"sha256:" + id}}, tag, 503)
	if requests.Load() != 3 {
		t.Fatalf("unexpected number of requests: %d", requests.Load())
	}
}

func TestStorageChecksHistoricalDependencyLinksAndThemeRegistration(t *testing.T) {
	dir := t.TempDir()
	builds := filepath.Join(dir, "data", "builds")
	old := filepath.Join(dir, "releases", "build-12-1-aaaaaaaaaaaa", "node_modules")
	registered := filepath.Join(dir, "releases", "build-15-1-bbbbbbbbbbbb", "site")
	for _, path := range []string{old, registered, builds} {
		if err := os.MkdirAll(path, 0700); err != nil {
			t.Fatal(err)
		}
	}
	link := filepath.Join(builds, "node_modules")
	if err := os.Symlink(old, link); err != nil {
		t.Fatal(err)
	}
	got, err := releaseDependencies(builds, []model.Theme{{SourcePath: registered}})
	if err != nil || !slices.Contains(got, platformupdate.ReleaseReference(old)) || !slices.Contains(got, platformupdate.ReleaseReference(registered)) {
		t.Fatal(got, err)
	}
	if err = os.Remove(old); err != nil {
		t.Fatal(err)
	}
	if _, err = releaseDependencies(builds, nil); err == nil {
		t.Fatal("uncertain link ignored")
	}
}
