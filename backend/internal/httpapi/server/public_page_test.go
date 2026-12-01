package server

import (
	"context"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/db"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/publicpage"
)

func TestAdminPublicPageAppearance(t *testing.T) {
	dir := t.TempDir()
	env := setupApply(t, func(ctx context.Context, env *testEnv) {
		if _, err := db.ApplyMigrations(ctx, env.pool); err != nil {
			t.Fatal(err)
		}
		env.mutateConfig = func(cfg *Config) { cfg.PublicPage = publicpage.New(dir) }
	})
	user, admin := adminClient(env)
	_, memberToken, memberCSRF := env.createUserSession("public-page-member")
	restricted, restrictedCSRF, _, err := env.store.Sessions.CreateWithKind(t.Context(), user.ID, model.SessionKindRestricted, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	const path = "/api/v1/admin/public-page"
	want := legacyPublicPageAppearance{ColorScheme: "dark", Background: "plain"}
	for _, client := range []*tclient{env.clientFor(memberToken, memberCSRF), env.clientFor(restricted, restrictedCSRF)} {
		adminRequest(t, client, http.MethodGet, path, nil, http.StatusForbidden)
		adminRequest(t, client, http.MethodPut, path, want, http.StatusForbidden)
	}
	adminRequest(t, env.newClient(), http.MethodGet, path, nil, http.StatusUnauthorized)
	adminRequest(t, env.clientFor(admin.token, ""), http.MethodPut, path, want, http.StatusForbidden)
	adminRequest(t, admin, http.MethodPut, path, want, http.StatusPreconditionRequired)

	headers, raw := adminRequest(t, admin, http.MethodGet, path, nil, http.StatusOK)
	initialETag := headers.Get("ETag")
	var got legacyPublicPageAppearance
	decodeJSONBody(t, raw, &got)
	if got != (legacyPublicPageAppearance{ColorScheme: "system", Background: "aurora"}) || initialETag == "" || headers.Get("Cache-Control") != "no-store" {
		t.Fatalf("initial appearance = %+v, headers = %v", got, headers)
	}
	write := func(body legacyPublicPageAppearance, expected int) http.Header {
		t.Helper()
		status, headers, raw := admin.do(http.MethodPut, path, body, map[string]string{"If-Match": initialETag})
		if status != expected {
			t.Fatalf("PUT %s = %d, want %d: %s", path, status, expected, raw)
		}
		if expected == http.StatusOK {
			decodeJSONBody(t, raw, &got)
			if got != body || headers.Get("ETag") == "" || headers.Get("ETag") == initialETag {
				t.Fatalf("saved appearance = %+v, headers = %v", got, headers)
			}
		}
		return headers
	}
	write(legacyPublicPageAppearance{ColorScheme: "dark", Background: "url(https://example.test)"}, http.StatusBadRequest)
	saved := write(want, http.StatusOK)
	write(legacyPublicPageAppearance{ColorScheme: "light", Background: "aurora"}, http.StatusPreconditionFailed)
	headers, raw = adminRequest(t, admin, http.MethodGet, path, nil, http.StatusOK)
	decodeJSONBody(t, raw, &got)
	if got != want || headers.Get("ETag") != saved.Get("ETag") {
		t.Fatalf("read published appearance = %+v, headers = %v", got, headers)
	}
}

func TestAdminPublicPageRequiresPublicationDirectory(t *testing.T) {
	env := setup(t)
	_, admin := adminClient(env)
	_, raw := adminRequest(t, admin, http.MethodGet, "/api/v1/admin/public-page", nil, http.StatusServiceUnavailable)
	if _, code := decodeProblem(t, raw); code != "public_page_unavailable" {
		t.Fatalf("unexpected problem: %s", raw)
	}
}
func TestPublicPageSiteWorkspaceAndPublication(t *testing.T) {
	dir := t.TempDir()
	control := newCaddyControlFake()
	control.capabilities = caddymanage.Capabilities{Compression: true}
	env := setupApply(t, func(ctx context.Context, env *testEnv) {
		if _, err := db.ApplyMigrations(ctx, env.pool); err != nil {
			t.Fatal(err)
		}
		env.mutateConfig = func(cfg *Config) {
			cfg.PublicPage = publicpage.New(dir)
			cfg.CaddyControl = control.control
			cfg.CaddyManagementEnabled = true
		}
	})
	owner, admin := adminClient(env)
	entries := []caddyconfig.Site{
		{ID: "manager-public-fixture", Kind: caddyconfig.KindStatic, Hosts: []string{caddyconfig.PublicPageHost}, Listen: []string{":443"}, Root: caddyconfig.PublicPageRoot},
		{ID: "manager-private-fixture", Kind: caddyconfig.KindReverseProxy, Hosts: []string{caddyconfig.PublicPageHost}, Listen: []string{"100.64.0.1:443"}},
		{ID: "manager-public-alias", Kind: caddyconfig.KindStatic, Hosts: []string{"192.0.2.10"}, Listen: []string{":80"}, Root: caddyconfig.PublicPageRoot},
	}
	for i := 0; i < 2; i++ {
		if count, err := env.store.SyncCaddySites(t.Context(), owner.ID, entries); err != nil || count != 1 {
			t.Fatalf("sync public site: count %d, error %v", count, err)
		}
	}
	_, raw := adminRequest(t, admin, http.MethodGet, "/api/v1/sites", nil, http.StatusOK)
	var list struct{ Sites []siteDTO }
	decodeJSONBody(t, raw, &list)
	if len(list.Sites) != 1 {
		t.Fatalf("expected one public site, got %+v", list.Sites)
	}
	site := list.Sites[0]
	if site.Kind != "public_page" || site.Visibility != "public" || site.Workspace != (siteWorkspace{HasCaddy: true, PublicPage: true}) {
		t.Fatalf("public site = %+v", site)
	}
	path := "/api/v1/sites/" + site.SiteID
	adminRequest(t, admin, http.MethodGet, path+"/theme", nil, http.StatusConflict)
	adminRequest(t, admin, http.MethodGet, "/api/v1/sites/"+uuid.Nil.String()+"/public-page", nil, http.StatusNotFound)
	caddyHeaders, raw := adminRequest(t, admin, http.MethodGet, path+"/caddy", nil, http.StatusOK)
	var state caddyState
	decodeJSONBody(t, raw, &state)
	if !state.Capabilities.Convert || state.SettingsCapabilities != (caddymanage.Capabilities{Compression: true}) {
		t.Fatalf("public Caddy capabilities = %+v", state)
	}
	caddyRequest(t, admin, http.MethodPost, path+"/caddy/convert", nil, caddyHeaders.Get("ETag"), http.StatusOK)
	_, raw = adminRequest(t, admin, http.MethodGet, path, nil, http.StatusOK)
	decodeJSONBody(t, raw, &site)
	if site.ManagementMode != "platform" || site.Workspace != (siteWorkspace{HasCaddy: true, PublicPage: true}) {
		t.Fatalf("adopted public site = %+v", site)
	}

	page := path + "/public-page"
	headers, _ := adminRequest(t, admin, http.MethodGet, page, nil, http.StatusOK)
	want := publicpage.Appearance{Title: "访问管理台", NoticePreset: "custom", Notice: "联系站点管理员", Template: "compact", ColorScheme: "dark", Background: "plain"}
	adminRequest(t, admin, http.MethodPut, page, want, http.StatusPreconditionRequired)
	member, memberToken, memberCSRF := env.createUserSession("unprivileged-public-page")
	memberClient := env.clientFor(memberToken, memberCSRF)
	adminRequest(t, memberClient, http.MethodGet, page, nil, http.StatusNotFound)
	if _, err := env.pool.Exec(t.Context(), `INSERT INTO site_memberships (site_id,user_id,role) VALUES ($1,$2,'editor')`, site.SiteID, member.ID); err != nil {
		t.Fatal(err)
	}
	adminRequest(t, memberClient, http.MethodGet, page, nil, http.StatusForbidden)
	peer, peerToken, peerCSRF := env.createUserSession("public-page-peer-admin")
	peerClient := env.clientFor(peerToken, peerCSRF)
	if _, err := env.pool.Exec(t.Context(), `UPDATE users SET platform_role='admin' WHERE id=$1`, peer.ID); err != nil {
		t.Fatal(err)
	}
	adminRequest(t, peerClient, http.MethodGet, page, nil, http.StatusNotFound)
	if _, err := env.pool.Exec(t.Context(), `INSERT INTO site_memberships (site_id,user_id,role) VALUES ($1,$2,'editor')`, site.SiteID, peer.ID); err != nil {
		t.Fatal(err)
	}
	adminRequest(t, peerClient, http.MethodGet, page, nil, http.StatusForbidden)
	workspaceRequest(t, peerClient, http.MethodPut, page, want, headers.Get("ETag"), http.StatusForbidden)
	adminRequest(t, peerClient, http.MethodGet, "/api/v1/admin/public-page", nil, http.StatusForbidden)

	saved, raw := workspaceRequest(t, admin, http.MethodPut, page, want, headers.Get("ETag"), http.StatusOK)
	var got publicpage.Appearance
	decodeJSONBody(t, raw, &got)
	if got != want || saved.Get("ETag") == "" || saved.Get("ETag") == headers.Get("ETag") {
		t.Fatalf("public page save = %+v, ETag = %q", got, saved.Get("ETag"))
	}
	workspaceRequest(t, admin, http.MethodPut, page, want, headers.Get("ETag"), http.StatusPreconditionFailed)
	workspaceRequest(t, admin, http.MethodPut, "/api/v1/admin/public-page", legacyPublicPageAppearance{ColorScheme: "light", Background: "aurora"}, saved.Get("ETag"), http.StatusOK)
	published, err := os.ReadFile(filepath.Join(dir, "page-settings.json"))
	if err != nil {
		t.Fatal(err)
	}
	decodeJSONBody(t, published, &got)
	want.ColorScheme, want.Background = "light", "aurora"
	if got != want {
		t.Fatalf("legacy save changed scoped content: got %+v, want %+v", got, want)
	}
	if count, err := env.store.SyncCaddySites(t.Context(), owner.ID, entries[1:]); err != nil || count != 0 {
		t.Fatalf("sync missing public route: count %d, error %v", count, err)
	}
	adminRequest(t, admin, http.MethodGet, page, nil, http.StatusServiceUnavailable)
}
