package server

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/db"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/mediatask"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/siteprovision"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

// tinyJPEG is a valid 1x1 JPEG used for upload testing.
var tinyJPEG, _ = base64.StdEncoding.DecodeString(
	"/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==")

// footprintsWorld is the content world plus a valid base document.
func footprintsDoc() content.FootprintsDoc {
	return content.FootprintsDoc{Cities: []content.FootprintCity{{
		ID:          "110000",
		Name:        content.FootprintName{Zh: "北京", En: "Beijing"},
		Coordinates: content.FootprintCoordinates{Lng: 116.407526, Lat: 39.90403},
		Type:        "city", Adcode: "110000", VisitDate: "20240315",
		Places: []content.FootprintPlace{{
			ID: "110000-001", Name: content.FootprintName{Zh: "故宫", En: "Forbidden City"},
			Coordinates: content.FootprintCoordinates{Lng: 116.397026, Lat: 39.918058},
			Type:        "spot", VisitDate: "20240315",
		}},
	}}}
}

// TestFootprintsCRUD covers the footprint document lifecycle: read-empty,
// validation failures, persistence, and digest conflicts.
func TestFootprintsCRUD(t *testing.T) {
	_, c, siteID := contentWorld(t)

	status, _, raw := c.do("GET", "/api/v1/sites/"+siteID+"/content/footprints", nil, nil)
	if status != http.StatusOK {
		t.Fatalf("get footprints status = %d body = %s", status, raw)
	}
	var env struct {
		Digest string `json:"digest"`
	}
	decodeJSONBody(t, raw, &env)

	// Validation failures.
	bad := footprintsDoc()
	bad.Cities[0].VisitDate = "2024-03-15"
	status, _, raw = c.do("PUT", "/api/v1/sites/"+siteID+"/content/footprints",
		map[string]any{"footprints": bad}, map[string]string{"If-Match": `"` + env.Digest + `"`})
	if status != http.StatusBadRequest || !strings.Contains(string(raw), "validation_error") {
		t.Fatalf("bad visitDate status = %d body = %s", status, raw)
	}
	bad = footprintsDoc()
	bad.Cities[0].Coordinates.Lng = 200
	status, _, raw = c.do("PUT", "/api/v1/sites/"+siteID+"/content/footprints",
		map[string]any{"footprints": bad}, map[string]string{"If-Match": `"` + env.Digest + `"`})
	if status != http.StatusBadRequest {
		t.Fatalf("out-of-bounds coords status = %d", status)
	}
	bad = footprintsDoc()
	bad.Cities[0].Places = append(bad.Cities[0].Places, content.FootprintPlace{
		ID: "110000", Name: content.FootprintName{Zh: "x", En: "x"},
		Coordinates: content.FootprintCoordinates{Lng: 116.4, Lat: 39.9},
		Type:        "spot", VisitDate: "20240315",
	})
	status, _, raw = c.do("PUT", "/api/v1/sites/"+siteID+"/content/footprints",
		map[string]any{"footprints": bad}, map[string]string{"If-Match": `"` + env.Digest + `"`})
	if status != http.StatusBadRequest || !strings.Contains(string(raw), "duplicate id") {
		t.Fatalf("duplicate id status = %d body = %s", status, raw)
	}

	// Valid save + read back + conflict.
	good := footprintsDoc()
	status, _, raw = c.do("PUT", "/api/v1/sites/"+siteID+"/content/footprints",
		map[string]any{"footprints": good}, map[string]string{"If-Match": `"` + env.Digest + `"`})
	if status != http.StatusOK {
		t.Fatalf("put footprints status = %d body = %s", status, raw)
	}
	var saved struct {
		Footprints content.FootprintsDoc `json:"footprints"`
		Digest     string                `json:"digest"`
	}
	decodeJSONBody(t, raw, &saved)
	if len(saved.Footprints.Cities) != 1 || saved.Footprints.Cities[0].Places[0].Name.Zh != "故宫" {
		t.Fatalf("saved footprints = %+v", saved.Footprints)
	}
	status, _, _ = c.do("PUT", "/api/v1/sites/"+siteID+"/content/footprints",
		map[string]any{"footprints": good}, map[string]string{"If-Match": `"` + env.Digest + `"`})
	if status != http.StatusPreconditionFailed {
		t.Fatalf("stale save status = %d", status)
	}
}

// uploadPhoto posts one JPEG through the multipart endpoint.
func uploadPhoto(c *tclient, siteID string) (int, string, []byte) {
	return uploadPhotoAt(c, "/api/v1/sites/"+siteID+"/albums/photos")
}

func uploadPhotoAt(c *tclient, path string, keys ...string) (int, string, []byte) {
	var buf bytes.Buffer
	writer := multipart.NewWriter(&buf)
	for _, key := range keys {
		_ = writer.WriteField("uploadId", key)
	}
	part, _ := writer.CreateFormFile("file", "test.jpeg")
	_, _ = part.Write(tinyJPEG)
	_ = writer.Close()
	req, _ := http.NewRequest(http.MethodPost, c.env.base+path, &buf)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.Header.Set("Origin", c.env.base)
	if c.csrf != "" {
		req.Header.Set("X-CSRF-Token", c.csrf)
	}
	if c.token != "" {
		req.AddCookie(&http.Cookie{Name: sessionCookieName, Value: c.token})
	}
	resp, err := c.hc.Do(req)
	if err != nil {
		return 0, "", nil
	}
	defer resp.Body.Close()
	raw := make([]byte, 4096)
	n, _ := resp.Body.Read(raw)
	return resp.StatusCode, resp.Header.Get("ETag"), raw[:n]
}

func startTestAlbumRunner(t *testing.T, mediaTasks *store.MediaTaskStore, albums *content.Store) {
	t.Helper()
	indexerRoot := filepath.Join(repoRoot(t), "backend", "album-indexer")
	if _, err := os.Stat(filepath.Join(indexerRoot, "node_modules")); errors.Is(err, os.ErrNotExist) {
		t.Skip("install album-indexer dependencies with npm ci to run real album processing")
	} else if err != nil {
		t.Fatal(err)
	}
	runner := mediatask.NewRunner(mediatask.Config{
		Tasks:       mediaTasks,
		IndexerPath: filepath.Join(indexerRoot, "index.mjs"),
		ContentRoots: func(scopeID uuid.UUID) (string, string, string, error) {
			root := filepath.Join(albums.ContentRoot(scopeID), "albums")
			return filepath.Join(root, "photos"), filepath.Join(root, "thumbnails"), filepath.Join(root, "metadata"), nil
		},
		AlbumLock: func(scopeID uuid.UUID, run func() error) error {
			return albums.WithAlbumMetaLock(t.Context(), scopeID, run)
		},
	})
	if err := runner.CheckIndexer(t.Context()); err != nil {
		t.Fatalf("check album indexer: %v", err)
	}
	if err := runner.Start(t.Context()); err != nil {
		t.Fatalf("start media runner: %v", err)
	}
	t.Cleanup(runner.Stop)
}

func waitForAlbumTasks(t *testing.T, client *tclient, path string, ids ...string) {
	t.Helper()
	pending := make(map[string]bool, len(ids))
	for _, id := range ids {
		pending[id] = true
	}
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	for len(pending) > 0 {
		_, raw := adminRequest(t, client, http.MethodGet, path, nil, http.StatusOK)
		var list struct {
			Tasks []struct {
				ID      string          `json:"id"`
				Status  string          `json:"status"`
				Failure json.RawMessage `json:"failure"`
			} `json:"tasks"`
		}
		decodeJSONBody(t, raw, &list)
		for _, task := range list.Tasks {
			if !pending[task.ID] {
				continue
			}
			switch task.Status {
			case "failed":
				t.Fatalf("media task %s failed: %s", task.ID, task.Failure)
			case "succeeded":
				delete(pending, task.ID)
			}
		}
		if len(pending) != 0 {
			select {
			case <-ctx.Done():
				t.Fatalf("media tasks did not finish: %v", pending)
			case <-time.After(50 * time.Millisecond):
			}
		}
	}
}

// TestAlbumUploadProcessEditDelete drives the manager-owned indexer on a site
// with no selected theme, including upload, indexing, editing and deletion.
func TestAlbumUploadProcessEditDelete(t *testing.T) {
	var albums *content.Store
	env := setupApply(t, func(ctx context.Context, e *testEnv) {
		if _, err := db.ApplyMigrations(ctx, e.pool); err != nil {
			t.Fatalf("apply migrations: %v", err)
		}
		var err error
		if albums, err = content.New(e.provisionRoot); err != nil {
			t.Fatalf("content store: %v", err)
		}
		e.mutateConfig = func(cfg *Config) {
			cfg.Content = albums
			cfg.MediaTasks = store.New(e.pool).MediaTasks
		}
	})
	startTestAlbumRunner(t, env.store.MediaTasks, albums)

	ctx := context.Background()
	owner, token, csrf := env.createUserSession("albumowner")
	c := env.clientFor(token, csrf)
	site := createSite(ctx, t, env, "album-site", "Album Site", "", "zh-CN", owner.ID)
	siteID := site.Site.ID.String()
	provisioner, err := siteprovision.New(env.provisionRoot)
	if err != nil {
		t.Fatalf("provisioner: %v", err)
	}
	if err := provisioner.Provision(site.Site, site.Settings, ""); err != nil {
		t.Fatalf("provision: %v", err)
	}

	// Upload one JPEG: accepted, task queued.
	key := uuid.NewString()
	endpoint := "/api/v1/sites/" + siteID + "/albums/"
	status, _, raw := uploadPhotoAt(c, endpoint+"photos", key)
	if status != http.StatusAccepted {
		t.Fatalf("upload status = %d body = %s", status, raw)
	}
	var accepted struct {
		Path   string `json:"path"`
		TaskID string `json:"taskId"`
	}
	decodeJSONBody(t, raw, &accepted)
	if accepted.Path == "" || accepted.TaskID == "" {
		t.Fatalf("accepted = %+v", accepted)
	}

	status, _, repeat := uploadPhotoAt(c, endpoint+"photos", key)
	if status != 202 || !bytes.Equal(repeat, raw) {
		t.Fatalf("replay created another task: %s", repeat)
	}
	status, _, receipt := c.do("GET", endpoint+"tasks?uploadId="+key, nil, nil)
	if status != 200 || !bytes.Contains(receipt, []byte(accepted.Path)) || !bytes.Contains(receipt, []byte(accepted.TaskID)) {
		t.Fatalf("missing receipt %s", receipt)
	}
	if status, _, _ := uploadPhotoAt(c, endpoint+"photos", "bad"); status != 400 {
		t.Fatalf("bad id: %d", status)
	}
	waitForAlbumTasks(t, c, "/api/v1/sites/"+siteID+"/albums/tasks", accepted.TaskID)

	// The index and the current year document carry the photo with variants.
	status, _, raw = c.do("GET", "/api/v1/sites/"+siteID+"/albums", nil, nil)
	if status != http.StatusOK {
		t.Fatalf("albums status = %d body = %s", status, raw)
	}
	var indexEnv struct {
		Index struct {
			Years       []int `json:"years"`
			TotalPhotos int   `json:"totalPhotos"`
		} `json:"index"`
	}
	decodeJSONBody(t, raw, &indexEnv)
	if indexEnv.Index.TotalPhotos == 0 || len(indexEnv.Index.Years) == 0 {
		t.Fatalf("index = %+v", indexEnv.Index)
	}
	year := fmt.Sprintf("%d", indexEnv.Index.Years[len(indexEnv.Index.Years)-1])
	status, _, raw = c.do("GET", "/api/v1/sites/"+siteID+"/albums/"+year, nil, nil)
	if status != http.StatusOK {
		t.Fatalf("year status = %d body = %s", status, raw)
	}
	var yearEnv struct {
		Year struct {
			Photos []content.AlbumPhoto `json:"photos"`
		} `json:"year"`
		Digest string `json:"digest"`
	}
	decodeJSONBody(t, raw, &yearEnv)
	if len(yearEnv.Year.Photos) != 1 {
		t.Fatalf("year photos = %+v", yearEnv.Year)
	}
	photo := yearEnv.Year.Photos[0]
	if len(photo.Variants) == 0 {
		t.Fatal("indexer produced no thumbnail variants")
	}
	if photo.Path != accepted.Path {
		t.Fatalf("photo path %q != uploaded %q", photo.Path, accepted.Path)
	}

	photoID, err := uuid.Parse(photo.UUID)
	if err != nil || photoID == uuid.Nil {
		t.Fatal("album response missing platform photo UUID")
	}
	// Edit through the platform identity, independent of the public filename.
	editBody := map[string]any{"photos": []map[string]any{{
		"uuid": photo.UUID, "title": "测试照片", "description": "一张测试图", "alt": "alt text",
	}}}
	status, _, raw = c.do("PUT", "/api/v1/sites/"+siteID+"/albums/"+year, editBody,
		map[string]string{"If-Match": `"` + yearEnv.Digest + `"`})
	if status != http.StatusOK {
		t.Fatalf("year edit status = %d body = %s", status, raw)
	}
	decodeJSONBody(t, raw, &yearEnv)
	if yearEnv.Year.Photos[0].Title != "测试照片" || yearEnv.Year.Photos[0].Alt != "alt text" {
		t.Fatalf("edited photo = %+v", yearEnv.Year.Photos[0])
	}

	// Reference-checked deletion: a frozen release listing the photo blocks
	// the delete; without references it succeeds. The check reads release
	// trees on disk, so build one directly.
	releasesRoot := t.TempDir()
	releaseID := uuid.New()
	siteReleaseDir := filepath.Join(releasesRoot, site.Site.ID.String(), releaseID.String(), "albums", "metadata")
	if err := os.MkdirAll(siteReleaseDir, 0o755); err != nil {
		t.Fatal(err)
	}
	refDoc := fmt.Sprintf(`{"year":%s,"photos":[{"filename":%q,"path":%q}]}`, year, photo.Filename, photo.Path)
	if err := os.WriteFile(filepath.Join(siteReleaseDir, year+".json"), []byte(refDoc), 0o644); err != nil {
		t.Fatal(err)
	}
	contentStore, err := content.New(env.provisionRoot)
	if err != nil {
		t.Fatal(err)
	}
	refs, scanErr := content.ReleaseMetadataForSite(releasesRoot, site.Site.ID)
	if scanErr != nil {
		t.Fatalf("reference scan: %v", scanErr)
	}
	if len(refs) == 0 {
		t.Fatal("reference scan found no documents — the real release layout stores albums/<year>.json")
	}
	blocked := contentStore.DeleteAlbumPhoto(site.Site.ID, year, photo.Filename, refs, yearEnv.Digest)
	if blocked == nil {
		t.Fatal("delete with a live release reference must be refused")
	}
	var inUse *content.PhotoInUseError
	if !errors.As(blocked, &inUse) {
		t.Fatalf("expected PhotoInUseError, got %v", blocked)
	}

	// Without references the photo, thumbnails, and entry disappear.
	if err := contentStore.DeleteAlbumPhoto(site.Site.ID, year, photo.UUID, nil, yearEnv.Digest); err != nil {
		t.Fatalf("unreferenced delete: %v", err)
	}
	contentRoot := filepath.Join(env.provisionRoot, site.Site.ID.String(), "content")
	if _, err := os.Stat(filepath.Join(contentRoot, "albums", "photos", photo.Path)); !os.IsNotExist(err) {
		t.Fatal("original file still present after delete")
	}
	for _, variant := range photo.Variants {
		if _, err := os.Stat(filepath.Join(contentRoot, "albums", "thumbnails", variant.Path)); !os.IsNotExist(err) {
			t.Fatal("thumbnail still present after delete")
		}
	}
	_, _, raw = c.do("GET", "/api/v1/sites/"+siteID+"/albums/"+year, nil, nil)
	decodeJSONBody(t, raw, &yearEnv)
	if len(yearEnv.Year.Photos) != 0 {
		t.Fatalf("photo still listed after delete: %+v", yearEnv.Year.Photos)
	}
}

func TestAlbumThumbnailRequiresScopeAndServesOnlyDerivatives(t *testing.T) {
	env, owner, siteID := contentWorld(t)
	ctx := t.Context()
	member, memberToken, memberCSRF := env.createUserSession("album-thumbnail-viewer")
	if _, err := env.pool.Exec(ctx,
		"INSERT INTO site_memberships (site_id, user_id, role) VALUES ($1, $2, 'viewer')",
		mustUUID(siteID), member.ID,
	); err != nil {
		t.Fatal(err)
	}
	viewer := env.clientFor(memberToken, memberCSRF)
	_, outsiderToken, outsiderCSRF := env.createUserSession("album-thumbnail-outsider")
	outsider := env.clientFor(outsiderToken, outsiderCSRF)

	albumStore, err := content.New(env.provisionRoot)
	if err != nil {
		t.Fatal(err)
	}
	root := albumStore.ContentRoot(mustUUID(siteID))
	const image = "2026/hero-480.jpeg"
	write := func(name string, data []byte) {
		t.Helper()
		if _, err := albumStore.WriteFile(mustUUID(siteID), content.RootContent, name, data); err != nil {
			t.Fatal(err)
		}
	}
	write("albums/thumbnails/"+image, tinyJPEG)
	write("albums/photos/original.jpeg", tinyJPEG)
	write("albums/thumbnails/not-image.jpeg", []byte("<svg/>"))
	if err := os.Symlink("../photos/original.jpeg", filepath.Join(root, "albums/thumbnails/escaped.jpeg")); err != nil {
		t.Fatal(err)
	}

	endpoint := "/api/v1/sites/" + siteID + "/albums/thumbnail"
	request := func(c *tclient, path string, expected int) (http.Header, []byte) {
		t.Helper()
		return adminRequest(t, c, http.MethodGet, endpoint+"?path="+path, nil, expected)
	}
	h, body := request(viewer, "2026%2Fhero-480.jpeg", http.StatusOK)
	if !bytes.Equal(body, tinyJPEG) || h.Get("Content-Type") != "image/jpeg" ||
		h.Get("Cache-Control") != "private, no-store" || h.Get("Cross-Origin-Resource-Policy") != "same-origin" {
		t.Fatal("thumbnail did not preserve the image and private delivery headers")
	}
	request(outsider, "2026%2Fhero-480.jpeg", http.StatusNotFound)
	request(env.newClient(), "2026%2Fhero-480.jpeg", http.StatusUnauthorized)
	request(owner, "..%2Fphotos%2Foriginal.jpeg", http.StatusBadRequest)
	request(owner, "2026%2Fhero-480.jpeg&path=not-image.jpeg", http.StatusBadRequest)
	request(owner, "escaped.jpeg", http.StatusNotFound)
	request(owner, "not-image.jpeg", http.StatusNotFound)
}

func TestPlatformAlbumThumbnailUsesLibraryScope(t *testing.T) {
	env, library := platformContentWorld(t)
	_, token, csrf := env.createUserSession("library-thumbnail-viewer")
	if _, err := library.WriteFile(content.PlatformScopeID, content.RootContent, "albums/thumbnails/library.jpeg", tinyJPEG); err != nil {
		t.Fatal(err)
	}
	h, body := adminRequest(t, env.clientFor(token, csrf), http.MethodGet,
		"/api/v1/content/albums/thumbnail?path=library.jpeg", nil, http.StatusOK)
	if h.Get("Content-Type") != "image/jpeg" || !bytes.Equal(body, tinyJPEG) {
		t.Fatal("listed platform thumbnail was not read from the library")
	}
}

func TestPlatformAlbumIndexerProcessesLegacyAndNewTasks(t *testing.T) {
	env, library := platformContentWorld(t)
	operator, admin := adminClient(env)
	theme := registerRemovalTheme(t, env, t.TempDir(), "")
	legacyTask := uuid.New()
	if _, err := env.pool.Exec(t.Context(), `INSERT INTO site_media_tasks (id, site_id, theme_id, kind, requested_by)
		VALUES ($1,$2,$3,'album-index',$4)`, legacyTask, content.PlatformScopeID, theme.ID, operator.ID); err != nil {
		t.Fatal(err)
	}
	const base = "/api/v1/content/albums"
	status, _, raw := uploadPhotoAt(admin, base+"/photos")
	if status != http.StatusAccepted {
		t.Fatalf("platform upload: HTTP %d %s", status, raw)
	}
	var accepted struct {
		Path   string `json:"path"`
		TaskID string `json:"taskId"`
	}
	decodeJSONBody(t, raw, &accepted)
	var themeID *uuid.UUID
	if err := env.pool.QueryRow(t.Context(), `SELECT theme_id FROM site_media_tasks WHERE id=$1 AND site_id=$2`,
		accepted.TaskID, content.PlatformScopeID).Scan(&themeID); err != nil || themeID != nil {
		t.Fatalf("new platform upload task has an unexpected theme ID %v or query error: %v", themeID, err)
	}
	startTestAlbumRunner(t, env.store.MediaTasks, library)
	waitForAlbumTasks(t, admin, base+"/tasks", legacyTask.String(), accepted.TaskID)
	_, raw = adminRequest(t, admin, http.MethodGet, base, nil, http.StatusOK)
	var result struct {
		Index content.AlbumIndex `json:"index"`
	}
	decodeJSONBody(t, raw, &result)
	if result.Index.TotalPhotos != 1 || len(result.Index.Years) != 1 {
		t.Fatalf("platform index = %+v", result.Index)
	}
	_, raw = adminRequest(t, admin, http.MethodGet, fmt.Sprintf("%s/%d", base, result.Index.Years[0]), nil, http.StatusOK)
	var year struct {
		Year content.AlbumYear `json:"year"`
	}
	decodeJSONBody(t, raw, &year)
	if len(year.Year.Photos) != 1 || year.Year.Photos[0].Path != accepted.Path || len(year.Year.Photos[0].Variants) != 1 {
		t.Fatalf("indexed platform photos = %+v", year.Year.Photos)
	}
	variant := year.Year.Photos[0].Variants[0]
	headers, data := adminRequest(t, admin, http.MethodGet, base+"/thumbnail?path="+url.QueryEscape(variant.Path), nil, http.StatusOK)
	if headers.Get("Content-Type") != "image/webp" || http.DetectContentType(data) != "image/webp" {
		t.Fatal("indexed platform thumbnail was not served as WebP")
	}
	adminRequest(t, admin, http.MethodDelete, "/api/v1/themes/"+theme.ID.String(), nil, http.StatusNoContent)
}
