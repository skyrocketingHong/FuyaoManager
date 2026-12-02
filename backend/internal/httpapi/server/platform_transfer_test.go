package server

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/contentmigration"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/db"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

func TestFirstUpdateTransfersPlatformContentAndQueuesOnlyLiveTheme(t *testing.T) {
	ctx := t.Context()
	env := setupAtVersion(t, 29)
	owner := insertV1User(t, env, "legacy-owner", "active")
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := env.pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	// The second site deliberately fails after the first one's SQL and staged
	// files have changed. These are legacy rows; seed without the current store.
	first := uuid.MustParse("10000000-0000-4000-8000-000000000001")
	second := uuid.MustParse("10000000-0000-4000-8000-000000000002")
	for _, site := range []uuid.UUID{first, second} {
		exec("INSERT INTO sites(id,slug) VALUES ($1,$2)", site, site.String())
		exec("INSERT INTO site_settings(site_id,name) VALUES ($1,'Legacy')", site)
		exec("INSERT INTO site_memberships(site_id,user_id,role) VALUES ($1,$2,'owner')", site, owner.ID)
	}
	if _, err := db.ApplyMigrations(ctx, env.pool); err != nil {
		t.Fatal(err)
	}
	platform := content.PlatformScopeID
	library, err := content.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err = contentmigration.InitializePlatform(library.SitesRoot); err != nil {
		t.Fatal(err)
	}
	local, err := content.New(env.provisionRoot)
	if err != nil {
		t.Fatal(err)
	}
	seed := func(scope *content.Store, id uuid.UUID, path, value string) {
		t.Helper()
		workspaceWrite(t, filepath.Join(scope.ContentRoot(id), path), []byte(value))
	}
	// The newly migrated schema is current here, so use the same content
	// writers and publish fixtures as the application for the remaining data.
	if _, _, err := env.store.Blog.SavePostDirectory(first, "travel", "Travel", content.Digest(nil)); err != nil {
		t.Fatal(err)
	}
	post, err := env.store.Blog.CreatePost(first, content.Post{Title: "Harbour", Slug: "harbour", Category: "travel", Categories: []string{"travel"}, Date: "2025-06-02", Body: "At sea."})
	if err != nil {
		t.Fatal(err)
	}
	seed(local, first, "data/friends.yaml", "online:\n  - name: Harbour\n    url: https://example.org/harbour\noffline: []\n")
	workspaceYAML(t, local, first, "data/footprints.yaml", footprintsDoc())
	seed(local, first, "albums/metadata/index.json", `{"years":[2025],"totalPhotos":1,"devices":[]}`)
	seed(local, first, "albums/metadata/2025.json", `{"year":2025,"photos":[{"filename":"shore","path":"2025/shore.jpg","title":"Shore"}]}`)
	seed(local, first, "albums/photos/2025/shore.jpg", "original bytes")
	seed(local, second, "images/dock.png", "incoming bytes")
	seed(library, platform, "images/dock.png", "current bytes")
	originalID, err := local.AlbumPhotoIdentities(first, "2025")
	if err != nil {
		t.Fatal(err)
	}
	theme, digest, name, version := fakeThemeFixture(t, env)
	build := fakeBuildInRoot(t, env, t.TempDir(), first, owner.ID, theme, name, version, digest, "live")
	if err := seedLiveRelease(env, first, build, owner.ID, t.TempDir()); err != nil {
		t.Fatal(err)
	}
	var live uuid.UUID
	if err := env.pool.QueryRow(ctx, "SELECT current_release_id FROM sites WHERE id=$1", first).Scan(&live); err != nil {
		t.Fatal(err)
	}
	transfer := func() error { return contentmigration.TransferPlatform(ctx, env.pool, local, library) }
	assertPending := func() {
		t.Helper()
		var pending, builds int
		if err := env.pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM platform_content_transfers WHERE completed_at IS NULL),
			(SELECT count(*) FROM site_builds WHERE deployment_status='waiting')`).Scan(&pending, &builds); err != nil {
			t.Fatal(err)
		}
		if pending != 2 || builds != 0 {
			t.Fatalf("partial SQL transfer: pending=%d queued=%d", pending, builds)
		}
		for _, site := range []uuid.UUID{first, second} {
			sources, err := env.store.GetContentSources(ctx, site)
			if err != nil || sources.Sources != store.IndependentSources() {
				t.Fatalf("premature source switch: %v %v", sources, err)
			}
		}
		if _, err := env.store.Blog.GetPost(first, post.ID); err != nil {
			t.Fatalf("legacy article was lost: %v", err)
		}
	}
	assertPending()
	if err := transfer(); err == nil || !strings.Contains(err.Error(), "dock.png") {
		t.Fatalf("expected image conflict: %v", err)
	}
	assertPending()
	if _, _, err := library.ReadFile(platform, content.RootContent, "albums/metadata/2025.json"); !errors.Is(err, content.ErrNotFound) {
		t.Fatalf("partial album visible: %v", err)
	}
	seed(local, second, "images/dock.png", "current bytes")

	// A deferred constraint makes the actual database COMMIT fail after the
	// filesystem swap. A retry must recover the pre-swap tree before remerging.
	exec("CREATE TABLE unavailable_build(id uuid PRIMARY KEY)")
	exec(`ALTER TABLE platform_content_transfers ADD CONSTRAINT fail_transfer_commit FOREIGN KEY(build_id)
		REFERENCES unavailable_build(id) DEFERRABLE INITIALLY DEFERRED`)
	if err := transfer(); err == nil || !strings.Contains(err.Error(), "fail_transfer_commit") {
		t.Fatalf("expected a failed commit: %v", err)
	}
	assertPending()
	exec("ALTER TABLE platform_content_transfers DROP CONSTRAINT fail_transfer_commit")
	seed(local, first, "albums/metadata/2025.json", `{"year":2025,"photos":[{"filename":"shore","path":"2025/shore.jpg","title":"New title"}]}`)
	if err := transfer(); err != nil {
		t.Fatalf("retry after interrupted commit: %v", err)
	}
	if err := transfer(); err != nil {
		t.Fatalf("second start: %v", err)
	}
	for _, site := range []uuid.UUID{first, second} {
		sources, err := env.store.GetContentSources(ctx, site)
		if err != nil || sources.Sources != store.PlatformSources() {
			t.Fatalf("sources: %v %v", sources, err)
		}
	}
	got, err := env.store.Blog.GetPost(platform, "@harbour")
	if err != nil || got.ID != post.ID {
		t.Fatalf("article lost its ID or slug: %v %v", got, err)
	}
	album, _, err := library.GetAlbumYear(platform, "2025")
	if err != nil || len(album.Photos) != 1 || album.Photos[0].UUID != originalID["2025/shore.jpg"] || album.Photos[0].Title != "New title" {
		t.Fatalf("photo recovery: %+v %v", album, err)
	}
	friends, _, err := library.GetFriends(platform)
	if err != nil || len(friends.Online) != 1 || friends.Online[0].Name != "Harbour" {
		t.Fatalf("friends: %+v %v", friends, err)
	}
	places, _, err := library.GetFootprints(platform)
	if err != nil || len(places.Cities) != 1 || len(places.Cities[0].Places) != 1 {
		t.Fatalf("places: %+v %v", places, err)
	}
	if _, err := os.Stat(filepath.Join(local.ContentRoot(first), "albums/photos/2025/shore.jpg")); err != nil {
		t.Fatal("legacy original not retained", err)
	}

	var current, base, frozenTheme uuid.UUID
	var storedName, buildStatus, deployStatus string
	var sameSources bool
	if err := env.pool.QueryRow(ctx, `SELECT s.current_release_id,b.deployment_base,b.theme_row_id,b.theme_id,b.status,b.deployment_status,b.content_sources=cs.sources
		FROM platform_content_transfers tr JOIN sites s ON s.id=tr.site_id JOIN site_builds b ON b.id=tr.build_id
		JOIN site_content_sources cs ON cs.site_id=s.id WHERE s.id=$1 AND tr.completed_at IS NOT NULL`, first).Scan(&current, &base, &frozenTheme, &storedName, &buildStatus, &deployStatus, &sameSources); err != nil {
		t.Fatal(err)
	}
	if current != live || base != live || frozenTheme != theme || storedName != name || buildStatus != "queued" || deployStatus != "waiting" || !sameSources {
		t.Fatalf("unexpected live/queued build: %v %v %v %s %s %s %t", current, base, frozenTheme, storedName, buildStatus, deployStatus, sameSources)
	}
	var count int
	if err := env.pool.QueryRow(ctx, `SELECT count(*) FROM site_builds WHERE deployment_status='waiting'`).Scan(&count); err != nil || count != 1 {
		t.Fatalf("duplicate or missing automatic build: %d %v", count, err)
	}
}
