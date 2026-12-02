package server

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/contentbind"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

func TestContentWorkflowTracksActualReleaseAndRestoresThroughEditing(t *testing.T) {
	w := newWorkspaceTestWorld(t)
	first := w.createSite(t, "workflow-first")
	second := w.createSite(t, "workflow-second")
	independent := w.createSite(t, "workflow-independent")
	w.useIndependentContent(t, independent.Site.ID)
	for _, site := range []store.SiteRecord{first, second} {
		_, etag := workspaceSources(t, w.client, site.Site.ID)
		sources := store.IndependentSources()
		sources.Posts = "platform"
		workspaceRequest(t, w.client, "PUT", "/api/v1/sites/"+site.Site.ID.String()+"/content-sources", map[string]any{"sources": sources}, etag, 200)
	}
	root := w.library.ContentRoot(content.PlatformScopeID)
	workspaceWrite(t, filepath.Join(root, "posts/tech/example.md"), []byte("---\ntitle: Original\nslug: example\ndate: '2026-01-02'\n---\n\nFirst version.\n"))
	if err := contentbind.InitializeDatabasePosts(t.Context(), w.env.pool, w.local, w.library, w.env.store.Blog, w.env.store.PostMedia); err != nil {
		t.Fatal(err)
	}
	post, err := w.library.GetPost(content.PlatformScopeID, "tech/example.md")
	if err != nil {
		t.Fatal(err)
	}
	frozen := store.ContentInputs{Collections: map[string]string{}, Posts: map[string]string{}}
	if err := w.env.store.Blog.ExportPostsWithInputs(t.Context(), content.PlatformScopeID, t.TempDir(), &frozen); err != nil {
		t.Fatal(err)
	}
	if frozen.Posts[post.ID] != post.Digest || frozen.Collections["posts"] == "" {
		t.Fatalf("Unexpected frozen input: %+v", frozen)
	}
	post.Title = "Edited title"
	postPath := "/api/v1/content/posts/" + post.ID
	saved, _ := workspaceRequest(t, w.client, "PUT", postPath, post, `"`+post.Digest+`"`, 200)
	if saved.Get("ETag") == `"`+post.Digest+`"` {
		t.Fatal("Saving a new version did not change the ETag")
	}
	historyPath := "/api/v1/content/post-revisions/" + post.ID
	_, raw := workspaceRequest(t, w.client, "GET", historyPath, nil, "", 200)
	var history struct{ Revisions []store.PostRevisionSummary }
	decodeJSONBody(t, raw, &history)
	if len(history.Revisions) != 2 || history.Revisions[0].Title != "Edited title" || history.Revisions[1].Title != "Original" {
		t.Fatalf("Unexpected history: %+v", history)
	}
	_, raw = workspaceRequest(t, w.client, "GET", historyPath+"/"+history.Revisions[1].ID.String(), nil, "", 200)
	var revision struct{ Post content.Post }
	decodeJSONBody(t, raw, &revision)
	if revision.Post.Title != "Original" || revision.Post.Digest != post.Digest {
		t.Fatalf("Unexpected original revision: %+v", revision)
	}
	workspaceRequest(t, w.client, "PUT", postPath, revision.Post, `"`+revision.Post.Digest+`"`, 412)
	workspaceRequest(t, w.client, "GET", "/api/v1/sites/"+independent.Site.ID.String()+"/content/post-revisions/"+post.ID, nil, "", 404)
	readImpact := func(firstStatus string, firstRelease uuid.UUID) {
		t.Helper()
		_, raw := workspaceRequest(t, w.client, "GET", "/api/v1/content/impact/posts?postId="+post.ID, nil, "", 200)
		var impact struct{ Sites []contentImpactSite }
		decodeJSONBody(t, raw, &impact)
		if len(impact.Sites) != 2 {
			t.Fatalf("Unexpected impacted sites: %+v", impact)
		}
		for _, site := range impact.Sites {
			want, release := "unpublished", uuid.Nil
			if site.SiteID == first.Site.ID {
				want, release = firstStatus, firstRelease
			}
			if site.Status != want || site.Scope != "platform" || site.CurrentDigest == "" ||
				(release != uuid.Nil && (site.ReleaseID == nil || *site.ReleaseID != release)) {
				t.Fatalf("Unexpected site status: %+v, want %s %s", site, want, release)
			}
		}
	}
	readImpact("unpublished", uuid.Nil)
	themeRow, manifestDigest, themeID, version := fakeThemeFixture(t, w.env)
	if _, err := w.env.store.Themes.SaveSelection(t.Context(), first.Site.ID, themeRow, w.owner.ID, []byte(`{}`), 0); err != nil {
		t.Fatal(err)
	}
	activate := func(inputs store.ContentInputs) uuid.UUID {
		t.Helper()
		build, err := w.env.store.Builds.CreateFromSiteSnapshot(t.Context(), first.Site.ID, w.owner.ID)
		if err != nil {
			t.Fatal(err)
		}
		if err := w.env.store.RecordBuildContentInputs(t.Context(), build.ID, inputs); err != nil {
			t.Fatal(err)
		}
		tx, err := w.env.pool.Begin(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(t.Context())
		if err := w.env.store.Releases.AcquirePublishLock(t.Context(), tx, first.Site.ID); err != nil {
			t.Fatal(err)
		}
		releaseID := uuid.New()
		_, err = w.env.store.Releases.ActivateWithinTx(t.Context(), tx, model.Release{
			ID: releaseID, SiteID: first.Site.ID, BuildID: build.ID,
			ThemeID: themeID, ThemeVersion: version, ManifestDigest: manifestDigest,
			CreatedBy: w.owner.ID, ReleaseDir: releaseID.String(), Reasons: []string{"manual"}, InputDigests: []byte(`{}`),
		})
		if err != nil {
			t.Fatal(err)
		}
		if err := tx.Commit(t.Context()); err != nil {
			t.Fatal(err)
		}
		return releaseID
	}
	previous := activate(frozen)
	readImpact("changed", previous)
	updated := store.ContentInputs{Collections: map[string]string{}, Posts: map[string]string{}}
	if err := w.env.store.Blog.ExportPostsWithInputs(t.Context(), content.PlatformScopeID, t.TempDir(), &updated); err != nil {
		t.Fatal(err)
	}
	latest := activate(updated)
	readImpact("current", latest)
	tx, err := w.env.pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(t.Context())
	if _, err := w.env.store.Releases.RollbackWithinTx(t.Context(), tx, first.Site.ID, previous); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}
	readImpact("changed", previous)
	workspaceRequest(t, w.client, "PUT", postPath, revision.Post, saved.Get("ETag"), 200)
}

func TestContentPublicationStatusUsesTheSelectedReleaseAndScope(t *testing.T) {
	releaseID := uuid.New()
	postID := uuid.NewString()
	frozen := &store.ContentInputs{Posts: map[string]string{postID: "saved"}}
	sources := store.ContentSources{Posts: "platform"}
	for _, test := range []struct {
		name                           string
		id                             uuid.UUID
		inputs                         *store.ContentInputs
		scope, current, status, digest string
	}{
		{"no release", uuid.Nil, nil, "platform", "saved", "unpublished", ""},
		{"older release", releaseID, nil, "platform", "saved", "unknown", ""},
		{"other source", releaseID, frozen, "independent", "saved", "unpublished", ""},
		{"same revision", releaseID, frozen, "platform", "saved", "current", "saved"},
		{"edited copy", releaseID, frozen, "platform", "new", "changed", "saved"},
	} {
		t.Run(test.name, func(t *testing.T) {
			status, digest := contentPublicationStatus(test.id, sources, test.inputs, "posts", test.scope, postID, test.current)
			if status != test.status || digest != test.digest {
				t.Fatalf("status=%s digest=%s", status, digest)
			}
		})
	}
}

func TestContentTargetAcceptsTheStoredSHA256Format(t *testing.T) {
	data := []byte(`{"resource":"posts","scope":"platform","digest":"` + content.Digest(nil) + `"}`)
	target, err := model.ParseContentTarget(data)
	if err != nil || target == nil || target.Digest != content.Digest(nil) {
		t.Fatalf("Unexpected target: %+v %v", target, err)
	}
}

func TestSavedModelCheckUsesTheSelectedRevision(t *testing.T) {
	w := newWorkspaceTestWorld(t)
	var called atomic.Int32
	provider := httptest.NewServer(http.HandlerFunc(func(response http.ResponseWriter, request *http.Request) {
		called.Add(1)
		if request.URL.Path != "/chat/completions" || request.Header.Get("Authorization") != "Bearer sample-provider-key" {
			t.Error("Model check used a different provider route or key")
		}
		response.Header().Set("Content-Type", "application/json")
		fmt.Fprint(response, `{"choices":[{"message":{"content":"OK"}}]}`)
	}))
	defer provider.Close()
	path := "/api/v1/content/ai"
	initial, _ := workspaceRequest(t, w.client, "GET", path, nil, "", 200)
	saved, _ := workspaceRequest(t, w.client, "PUT", path, map[string]string{
		"format": "openai", "baseUrl": provider.URL, "model": "test-model", "apiKey": "sample-provider-key",
	}, initial.Get("ETag"), 200)
	workspaceRequest(t, w.client, "POST", path+"/test", nil, initial.Get("ETag"), 412)
	if called.Load() != 0 {
		t.Fatal("A stale ETag caused a provider call")
	}
	workspaceRequest(t, w.client, "POST", path+"/test", nil, saved.Get("ETag"), 204)
	if called.Load() != 1 {
		t.Fatal("The configured model did not receive exactly one request")
	}
}
