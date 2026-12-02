package server

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/staticpackage"
)

func TestCaddyTakeoverPublishesTheOriginalDirectoryOnce(t *testing.T) {
	env, client, site, root, _ := managedPublicationWorld(t)
	source, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(source, "index.html"), []byte("original online page"), 0644); err != nil {
		t.Fatal(err)
	}
	identity, err := staticpackage.Inspect(t.Context(), source, false)
	if err != nil {
		t.Fatal(err)
	}
	root.current.StaticPackageEnabled = true
	// Remove the fixture's already-recorded adoption to exercise registration
	// and publication from the same starting state as an upgraded site.
	if _, err = env.pool.Exec(t.Context(), `DELETE FROM caddy_configuration_revisions WHERE site_id=$1`, site); err != nil {
		t.Fatal(err)
	}
	if _, err = env.pool.Exec(t.Context(), `DELETE FROM caddy_management WHERE site_id=$1`, site); err != nil {
		t.Fatal(err)
	}
	root.current.Adopted = false
	root.current.RootRevisionID = ""
	allow := false
	api := &API{store: env.store, publisher: root.manager, cfg: Config{CaddyManagementEnabled: true, BuildsRoot: root.builds, CaddyControl: func(ctx context.Context, r caddymanage.Request) (caddymanage.Result, error) {
		if r.Operation == "original-snapshot" {
			if !allow {
				return caddymanage.Result{}, caddymanage.ErrPermission
			}
			if r.SiteID != site.String() || r.ExpectedDigest != root.current.SourceDigest {
				t.Fatal(r)
			}
			return caddymanage.Result{OriginalRoot: source, OriginalDigest: identity.TreeDigest}, nil
		}
		return root.control(ctx, r)
	}}}
	step := func() {
		t.Helper()
		if worked, err := api.caddyTakeoverStep(t.Context()); err != nil || !worked {
			t.Fatal(worked, err)
		}
	}
	step()
	var state, reason string
	if err := env.pool.QueryRow(t.Context(), `SELECT takeover_state,takeover_reason FROM caddy_sites WHERE site_id=$1`, site).Scan(&state, &reason); err != nil || state != "blocked" || reason != "caddy_capability_denied" {
		t.Fatal(state, reason, err)
	}
	adminRequest(t, client, "POST", "/api/v1/sites/"+site.String()+"/caddy/takeover", map[string]any{}, 200)
	allow = true
	step()
	var build, release uuid.UUID
	if err := env.pool.QueryRow(t.Context(), `SELECT c.takeover_state,c.takeover_reason,c.takeover_build_id,s.current_release_id FROM caddy_sites c JOIN sites s ON s.id=c.site_id WHERE c.site_id=$1`, site).Scan(&state, &reason, &build, &release); err != nil || state != "complete" || reason != "" {
		t.Fatal(state, reason, err)
	}
	assertManagedPublicationCoherent(t, env, site, root, release)
	page, err := os.ReadFile(filepath.Join(root.releases, site.String(), build.String(), "index.html"))
	if err != nil || string(page) != "original online page" {
		t.Fatal(string(page), err)
	}
	if work, err := api.caddyTakeoverStep(t.Context()); err != nil || work {
		t.Fatal("replayed takeover", work, err)
	}
	if root.releaseCalls != 1 {
		t.Fatal(root.releaseCalls)
	}
	_, raw := adminRequest(t, client, "GET", "/api/v1/sites/"+site.String()+"/caddy", nil, 200)
	if !strings.Contains(string(raw), `"takeoverState":"complete"`) {
		t.Fatal(string(raw))
	}
}
