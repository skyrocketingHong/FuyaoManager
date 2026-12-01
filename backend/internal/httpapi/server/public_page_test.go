package server

import (
	"context"
	"net/http"
	"testing"
	"time"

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
	want := publicpage.Appearance{ColorScheme: "dark", Background: "plain"}
	for _, client := range []*tclient{env.clientFor(memberToken, memberCSRF), env.clientFor(restricted, restrictedCSRF)} {
		adminRequest(t, client, http.MethodGet, path, nil, http.StatusForbidden)
		adminRequest(t, client, http.MethodPut, path, want, http.StatusForbidden)
	}
	adminRequest(t, env.newClient(), http.MethodGet, path, nil, http.StatusUnauthorized)
	adminRequest(t, env.clientFor(admin.token, ""), http.MethodPut, path, want, http.StatusForbidden)
	adminRequest(t, admin, http.MethodPut, path, want, http.StatusPreconditionRequired)

	headers, raw := adminRequest(t, admin, http.MethodGet, path, nil, http.StatusOK)
	initialETag := headers.Get("ETag")
	var got publicpage.Appearance
	decodeJSONBody(t, raw, &got)
	if got != (publicpage.Appearance{ColorScheme: "system", Background: "aurora"}) || initialETag == "" || headers.Get("Cache-Control") != "no-store" {
		t.Fatalf("initial appearance = %+v, headers = %v", got, headers)
	}
	write := func(body publicpage.Appearance, expected int) http.Header {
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
	write(publicpage.Appearance{ColorScheme: "dark", Background: "url(https://example.test)"}, http.StatusBadRequest)
	saved := write(want, http.StatusOK)
	write(publicpage.Appearance{ColorScheme: "light", Background: "aurora"}, http.StatusPreconditionFailed)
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
