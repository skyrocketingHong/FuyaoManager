package server

import (
	"context"
	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/db"
	"strings"
	"testing"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
)

func TestCaddyAttachEntranceIsRetryableAndKeepsSiteIdentity(t *testing.T) {
	env, control, actor, client, _ := setupCaddyManagement(t, true)
	control.digest = caddymanage.Digest(nil)
	record := createSite(t.Context(), t, env, "entrance-demo", "Entrance", "", "en-US", actor.ID)
	id := record.Site.ID
	if err := env.store.Sites.MarkProvisioned(t.Context(), id, model.ProvisionFailure{}); err != nil {
		t.Fatal(err)
	}
	path := "/api/v1/sites/" + id.String() + "/caddy"
	var initial caddyState
	headers, raw := caddyRequest(t, client, "POST", path+"/entrance", map[string]any{"kind": "redirect"}, "", 200)
	decodeJSONBody(t, raw, &initial)
	if initial.SourceKey != caddymanage.ManagedSiteKey("redirect", id.String()) || initial.Management == nil || initial.Management.Revision != 1 || !initial.Capabilities.Edit {
		t.Fatal("invalid initial state", initial)
	}
	caddyRequest(t, client, "POST", path+"/entrance", map[string]any{"kind": "redirect"}, "", 200)
	caddyRequest(t, client, "POST", path+"/entrance", map[string]any{"kind": "static"}, "", 409)
	caddyRequest(t, client, "PUT", path+"/draft", map[string]any{"settings": map[string]any{"compression": "preserve", "cacheControl": "preserve", "securityHeaders": "preserve", "entrance": map[string]any{"enabled": true, "hosts": []string{"example.test"}, "listener": "web", "redirectUrl": "https://elsewhere.test/", "redirectStatus": 302}}}, headers.Get("ETag"), 200)
	for _, host := range []string{"example.test", "changed.test"} {
		entry := caddyconfig.Site{ID: "caddy-" + host, ManagedKey: initial.SourceKey, Kind: caddyconfig.KindRedirect, Hosts: []string{host}, Listen: []string{":443"}}
		if _, err := env.store.SyncCaddySites(t.Context(), actor.ID, []caddyconfig.Site{entry}); err != nil {
			t.Fatal(err)
		}
	}
	var count int
	if err := env.pool.QueryRow(t.Context(), `SELECT count(*) FROM caddy_sites WHERE source_key = $1 OR source_key IN ('caddy-example.test','caddy-changed.test')`, initial.SourceKey).Scan(&count); err != nil || count != 1 {
		t.Fatalf("count=%d err=%v", count, err)
	}
	if state, err := env.store.GetCaddyManagement(t.Context(), id); err != nil || len(state.History) != 2 {
		t.Fatal("lost history", state, err)
	}
}

func TestAdoptDiscoveredRedirectRequiresCurrentSourceAndPreservesMembership(t *testing.T) {
	ctx := t.Context()
	id := "caddy-" + strings.Repeat("a", 64)
	digest := caddymanage.Digest([]byte("reviewed source"))
	entry := caddymanage.Entrance{Enabled: true, Listener: "web", Hosts: []string{"redirect.example.test"}, RedirectStatus: 302, RedirectURL: "https://dest.example.test"}
	settings, _ := caddymanage.NormalizeSettings(caddymanage.Settings{Entrance: &entry})
	env := setupApply(t, func(ctx context.Context, env *testEnv) {
		if _, err := db.ApplyMigrations(ctx, env.pool); err != nil {
			t.Fatal(err)
		}
		env.mutateConfig = func(cfg *Config) {
			cfg.CaddyManagementEnabled = true
			cfg.CaddyControl = func(_ context.Context, r caddymanage.Request) (caddymanage.Result, error) {
				result := caddymanage.Result{SourceDigest: digest, Registered: true, Settings: settings}
				switch r.Operation {
				case "entrance-candidate":
					return result, nil
				case "entrance-adopt":
					if r.ExpectedDigest != digest {
						return caddymanage.Result{}, caddymanage.ErrConflict
					}
					return result, nil
				case "inspect", "adopt":
					result.Adopted = true
					result.RootRevisionID = caddyFakeAdoptID
					return result, nil
				default:
					return caddymanage.Result{}, caddymanage.ErrInvalidRequest
				}
			}
		}
	})
	op, client := adminClient(env)
	discovered := caddyconfig.Site{ID: id, Kind: caddyconfig.KindRedirect, Hosts: entry.Hosts, Listen: []string{":443"}}
	if _, err := env.store.SyncCaddySites(ctx, op.ID, []caddyconfig.Site{discovered}); err != nil {
		t.Fatal(err)
	}
	var siteID uuid.UUID
	if err := env.pool.QueryRow(ctx, `SELECT site_id FROM caddy_sites WHERE source_key=$1`, id).Scan(&siteID); err != nil {
		t.Fatal(err)
	}
	path := "/api/v1/sites/" + siteID.String() + "/caddy"
	headers, raw := caddyRequest(t, client, "GET", path, nil, "", 200)
	var state caddyState
	decodeJSONBody(t, raw, &state)
	if !state.EntranceImportable || !state.Capabilities.Convert {
		t.Fatal("missing reviewed acquisition capability", state)
	}
	caddyRequest(t, client, "POST", path+"/convert", map[string]any{}, strings.Replace(headers.Get("ETag"), digest, strings.Repeat("b", 64), 1), 409)
	_, raw = caddyRequest(t, client, "POST", path+"/convert", map[string]any{}, headers.Get("ETag"), 200)
	decodeJSONBody(t, raw, &state)
	if state.SourceKey != caddymanage.ManagedSiteKey("redirect", siteID.String()) || state.SiteID != siteID || state.Management == nil {
		t.Fatal("ownership lost during acquisition", state)
	}
	if _, err := env.store.SyncCaddySites(ctx, op.ID, []caddyconfig.Site{discovered}); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := env.pool.QueryRow(ctx, `SELECT count(*) FROM caddy_sites WHERE source_key=$1 OR adopted_source_key=$1`, id).Scan(&count); err != nil || count != 1 {
		t.Fatal("duplicate after initial resync", count, err)
	}
}

func TestCaddyRetryRecordsVerifiedApplyWithoutAnotherReload(t *testing.T) {
	_, control, _, client, item := setupCaddyManagement(t, true)
	path := "/api/v1/sites/" + item.SiteID.String() + "/caddy"
	headers, _ := caddyRequest(t, client, "GET", path, nil, "", 200)
	headers, _ = caddyRequest(t, client, "POST", path+"/convert", map[string]any{}, headers.Get("ETag"), 200)
	settings, _ := caddymanage.NormalizeSettings(caddymanage.Settings{})
	headers, _ = caddyRequest(t, client, "PUT", path+"/draft", map[string]any{"settings": settings}, headers.Get("ETag"), 200)
	headers, _ = caddyRequest(t, client, "POST", path+"/validate", map[string]any{}, headers.Get("ETag"), 200)
	_, err := control.control(t.Context(), caddymanage.Request{Operation: "deploy", SiteKey: item.SourceKey, ExpectedDigest: control.digest, ValidationID: caddyFakeValidationID})
	if err != nil {
		t.Fatal(err)
	}
	control.mu.Lock()
	control.previous = caddyFakeAdoptID
	control.validation = caddyFakeValidationID
	control.mu.Unlock()
	_, raw := caddyRequest(t, client, "GET", path, nil, "", 200)
	var s caddyState
	decodeJSONBody(t, raw, &s)
	if s.UnavailableReason != "caddy_deploy_pending_record" || !s.Capabilities.Deploy || s.Capabilities.Edit {
		t.Fatal("bad retry actions", s)
	}
	headers, _ = caddyRequest(t, client, "POST", path+"/deploy", map[string]any{}, headers.Get("ETag"), 200)
	_, count := control.snapshot()
	if count != 1 {
		t.Fatal("duplicate privileged deploy", count)
	}
	_, err = control.control(t.Context(), caddymanage.Request{Operation: "rollback", SiteKey: item.SourceKey, ExpectedDigest: control.digest, RevisionID: caddyFakeAdoptID})
	if err != nil {
		t.Fatal(err)
	}
	control.mu.Lock()
	control.previous = caddyFakeDeployID
	control.restored = caddyFakeAdoptID
	control.validation = ""
	control.mu.Unlock()
	_, raw = caddyRequest(t, client, "GET", path, nil, "", 200)
	decodeJSONBody(t, raw, &s)
	if s.RecoverableRollbackRevision == nil || *s.RecoverableRollbackRevision != 1 {
		t.Fatal("missing rollback receipt", s)
	}
	caddyRequest(t, client, "POST", path+"/rollback", map[string]any{"revision": 2}, headers.Get("ETag"), 409)
	caddyRequest(t, client, "POST", path+"/rollback", map[string]any{"revision": 1}, headers.Get("ETag"), 200)
	_, count = control.snapshot()
	if count != 2 {
		t.Fatal("duplicate privileged rollback", count)
	}
}
