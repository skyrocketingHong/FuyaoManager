package server

import (
	"context"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
)

func TestStaticArtifactDeletionProtectsLivePreviewAndRelease(t *testing.T) {
	env, buildsRoot, releasesRoot := setupPublish(t)
	ctx := context.Background()
	owner, token, csrf := env.createUserSession("artifactowner")
	editor, editorToken, editorCSRF := env.createUserSession("artifacteditor")
	if _, err := env.pool.Exec(ctx, `UPDATE users SET platform_role='admin' WHERE id=ANY($1)`, []uuid.UUID{owner.ID, editor.ID}); err != nil {
		t.Fatal(err)
	}
	site := createSite(ctx, t, env, "cleanup-test", "Cleanup test", "", "en-US", owner.ID).Site
	if _, err := env.pool.Exec(ctx, `INSERT INTO site_memberships (site_id,user_id,role) VALUES ($1,$2,'editor')`, site.ID, editor.ID); err != nil {
		t.Fatal(err)
	}
	client := env.clientFor(token, csrf)
	editorClient := env.clientFor(editorToken, editorCSRF)
	base := "/api/v1/sites/" + site.ID.String()
	row, digest, theme, version := fakeThemeFixture(t, env)
	selectThemeForSite(t, client, site.ID, theme, version)
	makeBuild := func(marker string) uuid.UUID {
		t.Helper()
		build := insertFakeSucceededBuild(t, env, site.ID, owner.ID, row, theme, version, digest, marker)
		task, err := env.store.Builds.Get(ctx, build)
		if err != nil {
			t.Fatal(err)
		}
		output := filepath.Join(buildsRoot, build.String(), "artifacts")
		if err := os.MkdirAll(filepath.Dir(output), 0o755); err != nil {
			t.Fatal(err)
		}
		// Move within the test's own filesystem and make the artifact
		// directory read-only as the real runner does.
		if err := os.Rename(task.ArtifactPath, output); err != nil {
			t.Fatal(err)
		}
		if err := os.Chmod(output, 0o555); err != nil {
			t.Fatal(err)
		}
		if err := env.store.Builds.MarkSucceeded(ctx, build, output, task.InputDigests); err != nil {
			t.Fatal(err)
		}
		return build
	}
	publishBuild := func(marker string) (uuid.UUID, releaseResp) {
		build := makeBuild(marker)
		return build, publishViaAPI(t, client, site.ID, build.String())
	}
	a, old := publishBuild("old")
	b, newer := publishBuild("newer")
	c, live := publishBuild("live")
	body := func(ids ...uuid.UUID) any { return map[string][]uuid.UUID{"ids": ids} }
	history := func(ids ...uuid.UUID) any { return map[string]any{"ids": ids, "deleteRecords": true} }
	buildCleanup := base + "/builds/artifacts/delete"
	releaseCleanup := base + "/releases/artifacts/delete"
	expect := func(requester *tclient, url string, payload any, code int) []byte {
		t.Helper()
		status, _, data := requester.do(http.MethodPost, url, payload, nil)
		if status != code {
			t.Fatalf("%s: HTTP %d want %d, %s", url, status, code, data)
		}
		return data
	}
	expect(editorClient, buildCleanup, body(a), http.StatusForbidden)
	deploying := makeBuild("deploying")
	for _, status := range []string{"waiting", "publishing"} {
		if _, err := env.pool.Exec(ctx, `UPDATE site_builds SET deployment_status=$2 WHERE id=$1`, deploying, status); err != nil {
			t.Fatal(err)
		}
		for _, request := range []any{body(deploying), history(deploying)} {
			if data := expect(client, buildCleanup, request, http.StatusConflict); !strings.Contains(string(data), `"artifact_protected"`) {
				t.Fatalf("active deployment in state %s was not protected: %s", status, data)
			}
		}
		if task, err := env.store.Builds.Get(ctx, deploying); err != nil || task.ArtifactState != "available" || task.DeploymentStatus != status {
			t.Fatalf("blocked cleanup changed deployment in state %s: %+v %v", status, task, err)
		}
		if _, err := os.Stat(filepath.Join(buildsRoot, deploying.String(), "artifacts", "index.html")); err != nil {
			t.Fatalf("blocked cleanup removed active deployment artifacts: %v", err)
		}
	}
	if _, err := env.pool.Exec(ctx, `UPDATE site_builds SET deployment_status='failed' WHERE id=$1`, deploying); err != nil {
		t.Fatal(err)
	}
	expect(client, buildCleanup, history(deploying), http.StatusNoContent)
	expect(client, releaseCleanup, body(old.ID, live.ID), http.StatusConflict)
	expect(client, releaseCleanup, history(live.ID), http.StatusConflict)
	if state, err := env.store.Releases.GetForUser(ctx, old.ID, site.ID, owner.ID); err != nil || state.ArtifactState != "available" {
		t.Fatalf("protected batch changed an eligible record: %+v %v", state, err)
	}
	pointer := filepath.Join(releasesRoot, site.ID.String(), "current")
	if err := os.Symlink(a.String(), pointer); err != nil {
		t.Fatal(err)
	}
	expect(client, releaseCleanup, body(old.ID, newer.ID), http.StatusConflict)
	if err := os.Remove(pointer); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(c.String(), pointer); err != nil {
		t.Fatal(err)
	}
	expect(client, releaseCleanup, body(old.ID, newer.ID), http.StatusNoContent)
	expect(client, releaseCleanup, body(old.ID, newer.ID), http.StatusNoContent)
	if _, err := os.Stat(filepath.Join(releasesRoot, site.ID.String(), a.String())); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("removed release artifacts remain: %v", err)
	}
	expect(client, base+"/releases/"+old.ID.String()+"/rollback", nil, http.StatusConflict)

	// Reusing a build after retiring its release must create a distinct row
	// that cannot be touched by retries for the old release.
	republished := publishViaAPI(t, client, site.ID, a.String())
	if republished.ID == old.ID {
		t.Fatal("old release history was overwritten")
	}
	expect(client, releaseCleanup, body(old.ID), http.StatusNoContent)
	expect(client, releaseCleanup, history(old.ID), http.StatusNoContent)
	if status, _, _ := client.do(http.MethodGet, base+"/releases/"+old.ID.String(), nil, nil); status != http.StatusNotFound {
		t.Fatalf("deleted release is still queryable: HTTP %d", status)
	}
	if html := fetchPublished(t, currentOriginURL(t, client, site.ID), ""); !strings.Contains(html, "fake:old") {
		t.Fatal("retry for old release changed the live publication")
	}

	preview := base + "/builds/" + b.String()
	// A port reservation also protects previews opened by another process.
	if _, _, err := env.store.NetworkEntries.EnsurePreviewEntry(ctx, site.ID, b, 25480, 25490); err != nil {
		t.Fatalf("reserve preview port: %v", err)
	}
	expect(client, buildCleanup, body(b, c), http.StatusConflict)
	if err := env.store.NetworkEntries.ReleasePreview(ctx, b); err != nil {
		t.Fatal(err)
	}
	expect(client, preview+"/preview-links", nil, http.StatusCreated)
	expect(client, buildCleanup, body(b, c), http.StatusConflict)
	expect(client, buildCleanup, history(b), http.StatusConflict)
	expect(client, preview+"/preview-close", nil, http.StatusNoContent)
	expect(client, buildCleanup, body(b, c), http.StatusNoContent)
	expect(client, preview+"/preview-links", nil, http.StatusConflict)
	if _, _, err := env.store.NetworkEntries.EnsurePreviewEntry(ctx, site.ID, b, 25480, 25490); err == nil {
		t.Fatal("deleted build acquired a preview reservation")
	}
	expect(client, buildCleanup, body(b, c), http.StatusNoContent)
	if artifact, err := env.store.Builds.Get(ctx, b); err != nil || artifact.ArtifactState != "deleted" {
		t.Fatalf("missing build history after deletion: %+v %v", artifact, err)
	}
	if _, err := os.Stat(filepath.Join(buildsRoot, b.String(), "artifacts")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("deleted build output still exists: %v", err)
	}

	failedBuild := makeBuild("failed")
	if _, err := env.pool.Exec(ctx, `UPDATE site_builds SET status='failed',artifact_path=NULL WHERE id=$1`, failedBuild); err != nil {
		t.Fatal(err)
	}
	workspace := filepath.Join(buildsRoot, failedBuild.String(), "ws")
	if err := os.MkdirAll(workspace, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(buildsRoot, a.String()), filepath.Join(workspace, "node_modules")); err != nil {
		t.Fatal(err)
	}
	if data := expect(client, buildCleanup, history(failedBuild, b), http.StatusConflict); !strings.Contains(string(data), `"artifact_referenced"`) {
		t.Fatalf("remaining release reference was not reported: %s", data)
	}
	if task, err := env.store.Builds.Get(ctx, failedBuild); err != nil || task.ArtifactState != "available" {
		t.Fatalf("blocked batch changed failed build: %+v %v", task, err)
	}
	expect(client, releaseCleanup, history(newer.ID), http.StatusNoContent)
	// Resume a hard deletion after its durable phase has already committed.
	if _, err := env.pool.Exec(ctx, `UPDATE site_builds SET artifact_state='deleting' WHERE id=$1`, failedBuild); err != nil {
		t.Fatal(err)
	}
	expect(client, buildCleanup, history(failedBuild, b), http.StatusNoContent)
	for _, id := range []uuid.UUID{failedBuild, b} {
		if status, _, _ := client.do(http.MethodGet, base+"/builds/"+id.String(), nil, nil); status != http.StatusNotFound {
			t.Fatalf("deleted build %s is still queryable: HTTP %d", id, status)
		}
		if _, err := os.Stat(filepath.Join(buildsRoot, id.String())); !errors.Is(err, os.ErrNotExist) {
			t.Fatalf("private build workspace still exists: %v", err)
		}
	}
	if _, err := os.Stat(filepath.Join(buildsRoot, a.String(), "artifacts", "index.html")); err != nil {
		t.Fatalf("cleanup touched a dependency link target: %v", err)
	}

	failedRelease := func(buildID uuid.UUID) (uuid.UUID, string) {
		t.Helper()
		build, err := env.store.Builds.Get(ctx, buildID)
		if err != nil {
			t.Fatal(err)
		}
		id := uuid.New()
		if err := env.store.Releases.RecordFailed(ctx, model.Release{
			ID: id, SiteID: site.ID, BuildID: buildID, ReleaseDir: buildID.String(), ThemeID: theme,
			ThemeVersion: version, ManifestDigest: digest, InputDigests: build.InputDigests,
			Reasons: []string{"manual"}, Failure: &model.PublishFailure{Stage: "workspace", Message: "test"}, CreatedBy: owner.ID,
		}); err != nil {
			t.Fatal(err)
		}
		staging := filepath.Join(releasesRoot, site.ID.String(), ".staging", id.String())
		if err := os.MkdirAll(staging, 0o755); err != nil {
			t.Fatal(err)
		}
		return id, staging
	}
	failedShared, sharedStage := failedRelease(a)
	orphanBuild := makeBuild("orphan")
	failedOrphan, orphanStage := failedRelease(orphanBuild)
	orphanOutput := filepath.Join(releasesRoot, site.ID.String(), orphanBuild.String())
	if err := os.Mkdir(orphanOutput, 0o755); err != nil {
		t.Fatal(err)
	}
	expect(client, releaseCleanup, history(failedShared, failedOrphan), http.StatusNoContent)
	for _, path := range []string{sharedStage, orphanStage, orphanOutput} {
		if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
			t.Fatalf("failed release tree %q still exists: %v", path, err)
		}
	}
	if html := fetchPublished(t, currentOriginURL(t, client, site.ID), ""); !strings.Contains(html, "fake:old") {
		t.Fatal("deleting failed release history changed another attempt's live files")
	}
}
