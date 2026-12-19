package server

import (
	"context"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/db"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
)

func TestCaddyAppsRequireAdminCSRFAndExactRevision(t *testing.T) {
	var calls atomic.Int32
	digest := strings.Repeat("a", 64)
	env := setupApply(t, func(ctx context.Context, env *testEnv) {
		if _, err := db.ApplyMigrations(ctx, env.pool); err != nil {
			t.Fatal(err)
		}
		env.mutateConfig = func(cfg *Config) {
			cfg.CaddyManagementEnabled = true
			cfg.CaddyControl = func(_ context.Context, req caddymanage.Request) (caddymanage.Result, error) {
				calls.Add(1)
				if req.Operation != "apps-read" && req.ExpectedDigest != digest {
					return caddymanage.Result{}, caddymanage.ErrConflict
				}
				return caddymanage.Result{SourceDigest: digest, Apps: &caddymanage.AppDocument{Sections: []caddymanage.AppSection{}, Durable: true}}, nil
			}
		}
	})
	owner, admin := adminClient(env)
	_, token, csrf := env.createUserSession("apps-member")
	restricted, restrictedCSRF, _, err := env.store.Sessions.CreateWithKind(t.Context(), owner.ID, model.SessionKindRestricted, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	change := map[string]string{"name": "http", "json": "{}"}
	for _, v := range []struct{ method, path string }{{"GET", caddyAppsAPI}, {"POST", caddyAppsAPI + "/validate"}, {"PUT", caddyAppsAPI}} {
		adminRequest(t, env.newClient(), v.method, v.path, nil, 401)
		adminRequest(t, env.clientFor(token, csrf), v.method, v.path, change, 403)
		adminRequest(t, env.clientFor(restricted, restrictedCSRF), v.method, v.path, change, 403)
		if v.method != http.MethodGet {
			adminRequest(t, env.clientFor(admin.token, ""), v.method, v.path, change, 403)
			adminRequest(t, admin, v.method, v.path, change, 428)
			caddyRequest(t, admin, v.method, v.path, change, "*", 412)
		}
	}
	if calls.Load() != 0 {
		t.Fatal("invalid request reached the controller")
	}
	headers, _ := caddyRequest(t, admin, "GET", caddyAppsAPI, nil, "", 200)
	tag := headers.Get("ETag")
	caddyRequest(t, admin, "POST", caddyAppsAPI+"/validate", change, tag, 200)
	caddyRequest(t, admin, "PUT", caddyAppsAPI, change, tag, 400)
	change["preview"] = digest
	caddyRequest(t, admin, "PUT", caddyAppsAPI, change, tag, 200)
	if calls.Load() != 3 {
		t.Fatalf("unexpected calls: %d", calls.Load())
	}
}
