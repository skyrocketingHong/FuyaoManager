package server

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/db"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/themeimport"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/themeregistry"
)

func readThemeReferences(t *testing.T, client *tclient, path string) []store.ThemeVersionReference {
	t.Helper()
	status, _, raw := client.do(http.MethodGet, path+"/usage", nil, nil)
	if status != http.StatusOK {
		t.Fatalf("read theme references: HTTP %d %s", status, raw)
	}
	var usage struct {
		References []store.ThemeVersionReference `json:"references"`
	}
	decodeJSONBody(t, raw, &usage)
	if usage.References == nil {
		t.Fatalf("missing references array: %s", raw)
	}
	return usage.References
}

func assertThemeRemovalConflict(t *testing.T, client *tclient, path string, refs []store.ThemeVersionReference) {
	t.Helper()
	status, headers, raw := client.do(http.MethodDelete, path, nil, nil)
	var problem struct {
		Code       string                        `json:"code"`
		References []store.ThemeVersionReference `json:"references"`
	}
	decodeJSONBody(t, raw, &problem)
	if status != http.StatusConflict || !strings.HasPrefix(headers.Get("Content-Type"), "application/problem+json") ||
		problem.Code != "theme_in_use" || !reflect.DeepEqual(refs, problem.References) {
		t.Fatalf("protected theme: HTTP %d %s, inspected references: %+v", status, raw, refs)
	}
}

func registerRemovalTheme(t *testing.T, env *testEnv, path, version string) model.Theme {
	t.Helper()
	if err := os.MkdirAll(path, 0700); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"theme.json", "theme.config.schema.json"} {
		raw, err := os.ReadFile(filepath.Join(fixtureThemeRoot(t), name))
		if err != nil {
			t.Fatal(err)
		}
		if name == "theme.json" && version != "" {
			raw, err = editJSON(raw, "version", version)
			if err != nil {
				t.Fatal(err)
			}
		}
		if err := os.WriteFile(filepath.Join(path, name), raw, 0600); err != nil {
			t.Fatal(err)
		}
	}
	theme, _, err := themeregistry.Register(t.Context(), env.store.Themes, filepath.Join(repoRoot(t), "contracts", "theme"), path)
	if err != nil {
		t.Fatal(err)
	}
	return theme
}

func TestDeleteThemeProtectsReferencesAndLocalSource(t *testing.T) {
	env := setup(t)
	ctx := t.Context()
	owner, token, csrf := env.createUserSession("theme-removal-admin")
	if _, err := env.pool.Exec(ctx, `UPDATE users SET platform_role='admin' WHERE id=$1`, owner.ID); err != nil {
		t.Fatal(err)
	}
	_, memberToken, memberCSRF := env.createUserSession("theme-removal-member")
	admin := env.clientFor(token, csrf)
	theme := registerRemovalTheme(t, env, t.TempDir(), "")
	path := "/api/v1/themes/" + theme.ID.String()
	for _, denied := range []struct {
		client  *tclient
		headers map[string]string
		status  int
	}{
		{env.newClient(), nil, http.StatusUnauthorized},
		{env.clientFor(memberToken, memberCSRF), nil, http.StatusForbidden},
		{admin, map[string]string{"X-CSRF-Token": "invalid"}, http.StatusForbidden},
	} {
		if status, _, raw := denied.client.do(http.MethodDelete, path, nil, denied.headers); status != denied.status {
			t.Fatalf("authorization: got HTTP %d %s, want %d", status, raw, denied.status)
		}
		if denied.headers == nil {
			if status, _, raw := denied.client.do(http.MethodGet, path+"/usage", nil, nil); status != denied.status {
				t.Fatalf("usage authorization: got HTTP %d %s, want %d", status, raw, denied.status)
			}
		}
	}
	if refs := readThemeReferences(t, admin, path); len(refs) != 0 {
		t.Fatalf("unused registration: %+v", refs)
	}
	site := createSite(ctx, t, env, "theme-removal", "Theme removal", "", "en-US", owner.ID)
	finishedTasks := []struct {
		id      uuid.UUID
		status  string
		failure *string
	}{
		{id: uuid.New(), status: "succeeded"},
		{id: uuid.New(), status: "failed", failure: new(`{"stage":"index","message":"example failure"}`)},
	}
	for _, task := range finishedTasks {
		if _, err := env.pool.Exec(ctx, `INSERT INTO site_media_tasks
			(id, site_id, kind, status, failure, requested_by, created_at, finished_at, theme_id)
			VALUES ($1,$2,'album-index',$3,$4,$5,'2026-01-01T00:00:00Z','2026-01-01T00:01:00Z',$6)`,
			task.id, site.Site.ID, task.status, task.failure, owner.ID, theme.ID); err != nil {
			t.Fatal(err)
		}
	}
	assertMediaHistory := func(themeRowID *uuid.UUID) {
		t.Helper()
		for _, task := range finishedTasks {
			var preserved bool
			err := env.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM site_media_tasks WHERE id=$1
				AND site_id=$2 AND status=$3 AND failure IS NOT DISTINCT FROM $4::jsonb AND requested_by=$5
				AND theme_id IS NOT DISTINCT FROM $6::uuid AND kind='album-index'
				AND created_at='2026-01-01T00:00:00Z' AND finished_at='2026-01-01T00:01:00Z')`,
				task.id, site.Site.ID, task.status, task.failure, owner.ID, themeRowID).Scan(&preserved)
			if err != nil || !preserved {
				t.Fatalf("media history for %s changed: %v", task.status, err)
			}
		}
	}
	if _, err := env.store.Themes.SaveSelection(ctx, site.Site.ID, theme.ID, owner.ID, []byte(`{}`), 0); err != nil {
		t.Fatal(err)
	}
	selectionRef := store.ThemeVersionReference{Kind: "site_selection", ID: &site.Site.ID, SiteID: &site.Site.ID, SiteName: "Theme removal", CanOpen: new(true)}
	// A selection created after the empty usage read still protects deletion.
	assertThemeRemovalConflict(t, admin, path, []store.ThemeVersionReference{selectionRef})
	if refs := readThemeReferences(t, admin, path); !reflect.DeepEqual(refs, []store.ThemeVersionReference{selectionRef}) {
		t.Fatalf("site selection: %+v", refs)
	}
	_, otherAdmin := adminClient(env)
	if refs := readThemeReferences(t, otherAdmin, path); !reflect.DeepEqual(refs, []store.ThemeVersionReference{{Kind: "site_selection", CanOpen: new(false)}}) {
		t.Fatalf("site detail exposed outside membership: %+v", refs)
	}
	assertMediaHistory(&theme.ID)
	if _, err := env.pool.Exec(ctx, `DELETE FROM site_theme_selections WHERE site_id=$1`, site.Site.ID); err != nil {
		t.Fatal(err)
	}
	build := fakeBuildInRoot(t, env, t.TempDir(), site.Site.ID, owner.ID, theme.ID, theme.ThemeID, theme.Version, theme.ManifestDigest, "theme-removal")
	if err := seedLiveRelease(env, site.Site.ID, build, owner.ID, t.TempDir()); err != nil {
		t.Fatal(err)
	}
	var release uuid.UUID
	if err := env.pool.QueryRow(ctx, `SELECT current_release_id FROM sites WHERE id=$1`, site.Site.ID).Scan(&release); err != nil {
		t.Fatal(err)
	}
	buildRef := store.ThemeVersionReference{Kind: "build", ID: &build, SiteID: &site.Site.ID, SiteName: "Theme removal", CanOpen: new(true), Status: "succeeded", ArtifactState: "available"}
	releaseRef := store.ThemeVersionReference{Kind: "release", ID: &release, SiteID: &site.Site.ID, SiteName: "Theme removal", CanOpen: new(true), Status: "live", ArtifactState: "available"}
	refs := readThemeReferences(t, admin, path)
	if !reflect.DeepEqual(refs, []store.ThemeVersionReference{buildRef, releaseRef}) {
		t.Fatalf("build and live release: %+v", refs)
	}
	assertThemeRemovalConflict(t, admin, path, refs)
	if _, err := env.pool.Exec(ctx, `UPDATE sites SET current_release_id=NULL WHERE id=$1`, site.Site.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := env.pool.Exec(ctx, `DELETE FROM site_releases WHERE id=$1`, release); err != nil {
		t.Fatal(err)
	}
	if _, err := env.pool.Exec(ctx, `UPDATE site_builds SET artifact_state='deleted' WHERE id=$1`, build); err != nil {
		t.Fatal(err)
	}
	buildRef.ArtifactState = "deleted"
	assertThemeRemovalConflict(t, admin, path, []store.ThemeVersionReference{buildRef})
	if _, err := env.pool.Exec(ctx, `DELETE FROM site_builds WHERE id=$1`, build); err != nil {
		t.Fatal(err)
	}
	for _, status := range []string{"queued", "running"} {
		id := uuid.New()
		if _, err := env.pool.Exec(ctx, `INSERT INTO site_media_tasks (id, site_id, kind, status, requested_by, theme_id)
			VALUES ($1,$2,'album-index',$3,$4,$5)`, id, site.Site.ID, status, owner.ID, theme.ID); err != nil {
			t.Fatal(err)
		}
		assertThemeRemovalConflict(t, admin, path, []store.ThemeVersionReference{{
			Kind: "media_task", ID: &id, SiteID: &site.Site.ID, SiteName: "Theme removal", CanOpen: new(true), Status: status,
		}})
		assertMediaHistory(&theme.ID)
		if _, err := env.pool.Exec(ctx, `DELETE FROM site_media_tasks WHERE id=$1`, id); err != nil {
			t.Fatal(err)
		}
	}
	if status, _, raw := admin.do(http.MethodDelete, path, nil, nil); status != http.StatusNoContent {
		t.Fatalf("remove local registration: HTTP %d %s", status, raw)
	}
	assertMediaHistory(nil)
	if _, err := os.Stat(filepath.Join(theme.SourcePath, "theme.json")); err != nil {
		t.Fatalf("external theme was touched: %v", err)
	}
	if status, _, raw := admin.do(http.MethodDelete, path, nil, nil); status != http.StatusNotFound || !strings.Contains(string(raw), `"theme_not_found"`) {
		t.Fatalf("remove missing theme: HTTP %d %s", status, raw)
	}
	if status, _, raw := admin.do(http.MethodGet, path+"/usage", nil, nil); status != http.StatusNotFound {
		t.Fatalf("read missing theme: HTTP %d %s", status, raw)
	}
}

func TestDeleteThemeProtectsConfiguredPlatformMediaTheme(t *testing.T) {
	env, _, id := platformContentWorld(t)
	_, admin := adminClient(env)
	path := "/api/v1/themes/" + id.String()
	refs := readThemeReferences(t, admin, path)
	if !reflect.DeepEqual(refs, []store.ThemeVersionReference{{Kind: "platform_media_setting", ID: &id}}) {
		t.Fatalf("configured theme: %+v", refs)
	}
	assertThemeRemovalConflict(t, admin, path, refs)
	if _, err := env.store.Themes.GetByRowID(t.Context(), id); err != nil {
		t.Fatalf("configured theme was removed: %v", err)
	}
}

func TestDeleteThemeManagedPackageAndRetry(t *testing.T) {
	root := t.TempDir()
	env := setupApply(t, func(ctx context.Context, env *testEnv) {
		if _, err := db.ApplyMigrations(ctx, env.pool); err != nil {
			t.Fatal(err)
		}
		importer, err := themeimport.New(t.Context(), store.New(env.pool), nil, "", root, "", slog.Default())
		if err != nil {
			t.Fatal(err)
		}
		env.mutateConfig = func(cfg *Config) { cfg.ThemeImporter = importer }
	})
	ctx := t.Context()
	owner, token, csrf := env.createUserSession("theme-package-admin")
	if _, err := env.pool.Exec(ctx, `UPDATE users SET platform_role='admin' WHERE id=$1`, owner.ID); err != nil {
		t.Fatal(err)
	}
	admin := env.clientFor(token, csrf)
	checkout := filepath.Join(root, fixtureThemeID, strings.Repeat("a", 40))
	theme := registerRemovalTheme(t, env, filepath.Join(checkout, "site"), "")
	checkout = filepath.Dir(theme.SourcePath)
	versionPath := "/api/v1/themes/" + theme.ID.String()
	ancestor := registerRemovalTheme(t, env, filepath.Dir(checkout), "99.0.0")
	refs := readThemeReferences(t, admin, versionPath)
	if !reflect.DeepEqual(refs, []store.ThemeVersionReference{{Kind: "shared_package", ID: &ancestor.ID, ThemeID: ancestor.ThemeID, Version: ancestor.Version}}) {
		t.Fatalf("checkout within another theme: %+v", refs)
	}
	assertThemeRemovalConflict(t, admin, versionPath, refs)
	if status, _, raw := admin.do(http.MethodDelete, "/api/v1/themes/"+ancestor.ID.String(), nil, nil); status != http.StatusNoContent {
		t.Fatalf("unregister ancestor theme: HTTP %d %s", status, raw)
	}
	if err := env.store.WithThemePackageLock(ctx, func() error {
		if status, _, raw := admin.do(http.MethodDelete, versionPath, nil, nil); status != http.StatusConflict ||
			!strings.Contains(string(raw), `"theme_install_busy"`) {
			t.Fatalf("concurrent package operation: HTTP %d %s", status, raw)
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	if status, _, raw := admin.do(http.MethodDelete, versionPath, nil, nil); status != http.StatusNoContent {
		t.Fatalf("remove managed checkout: HTTP %d %s", status, raw)
	}
	if _, err := os.Lstat(checkout); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("managed checkout still present: %v", err)
	}

	// Resume a persisted cleanup with an invalid package path on disk. The
	// package lock keeps the pathname reserved until a safe retry completes.
	outside := t.TempDir()
	if err := os.Symlink(outside, checkout); err != nil {
		t.Fatal(err)
	}
	id := uuid.New()
	if _, err := env.pool.Exec(ctx, `INSERT INTO theme_package_removals (id, theme_id, version, package_path) VALUES ($1,$2,$3,$4)`,
		id, theme.ThemeID, theme.Version, checkout); err != nil {
		t.Fatal(err)
	}
	if _, err := env.store.Themes.Register(ctx, theme); !errors.Is(err, store.ErrThemePackageBusy) {
		t.Fatalf("registering a package reserved for removal returned %v", err)
	}
	if _, err := env.store.Themes.Register(ctx, ancestor); !errors.Is(err, store.ErrThemePackageBusy) {
		t.Fatalf("registering a parent of a package reserved for removal returned %v", err)
	}
	path := "/api/v1/themes/" + id.String()
	if status, _, raw := admin.do(http.MethodDelete, path, nil, nil); status != http.StatusInternalServerError {
		t.Fatalf("malformed managed checkout: HTTP %d %s", status, raw)
	}
	status, _, raw := admin.do(http.MethodGet, "/api/v1/themes", nil, nil)
	var catalog struct {
		Themes          []themeDTO                  `json:"themes"`
		PendingRemovals []store.ThemePackageRemoval `json:"pendingRemovals"`
	}
	decodeJSONBody(t, raw, &catalog)
	if status != http.StatusOK || len(catalog.Themes) != 0 || len(catalog.PendingRemovals) != 1 ||
		catalog.PendingRemovals[0].ID != id || strings.Contains(string(raw), root) {
		t.Fatalf("retry catalog: HTTP %d %s", status, raw)
	}
	if _, err := os.Stat(outside); err != nil {
		t.Fatalf("symlink target was touched: %v", err)
	}
	if err := os.Remove(checkout); err != nil {
		t.Fatal(err)
	}
	if status, _, raw := admin.do(http.MethodDelete, path, nil, nil); status != http.StatusNoContent {
		t.Fatalf("retry interrupted cleanup: HTTP %d %s", status, raw)
	}
	if _, pending, err := env.store.ListThemeCatalog(ctx, true); err != nil || len(pending) != 0 {
		t.Fatalf("finished cleanup still pending: %v %v", pending, err)
	}
}
