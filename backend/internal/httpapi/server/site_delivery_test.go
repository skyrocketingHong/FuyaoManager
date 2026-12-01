package server

import (
	"archive/zip"
	"bytes"
	"context"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/publish"
)

type deliveryTestQueue struct{}

func (deliveryTestQueue) Enqueue(uuid.UUID) {}

func uploadWebsiteFixture(t *testing.T, client *tclient, path string, files map[string]string, want int, spa ...bool) buildDTO {
	t.Helper()
	var archive, form bytes.Buffer
	z := zip.NewWriter(&archive)
	for name, contents := range files {
		file, err := z.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = io.WriteString(file, contents); err != nil {
			t.Fatal(err)
		}
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	writer := multipart.NewWriter(&form)
	if len(spa) > 0 && spa[0] {
		if err := writer.WriteField("spaFallback", "true"); err != nil {
			t.Fatal(err)
		}
	}
	file, err := writer.CreateFormFile("file", "website.zip")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = file.Write(archive.Bytes()); err != nil {
		t.Fatal(err)
	}
	if err = writer.Close(); err != nil {
		t.Fatal(err)
	}
	req, err := http.NewRequest(http.MethodPost, client.env.base+path, &form)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.Header.Set("Origin", client.env.base)
	req.Header.Set("X-CSRF-Token", client.csrf)
	if client.token != "" {
		req.AddCookie(&http.Cookie{Name: sessionCookieName, Value: client.token})
	}
	response, err := client.hc.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	body, err := io.ReadAll(response.Body)
	if err != nil || response.StatusCode != want {
		t.Fatal(response.StatusCode, string(body), err)
	}
	var result buildDTO
	if want == 201 {
		decodeJSONBody(t, body, &result)
	}
	return result
}

func TestPackageUploadPreviewPublishAndRollbackWithoutTheme(t *testing.T) {
	env, client, site, root, _ := managedPublicationWorld(t)
	root.mu.Lock()
	root.current.StaticPackageEnabled = true
	root.mu.Unlock()
	if _, err := env.pool.Exec(t.Context(), `DELETE FROM site_theme_selections WHERE site_id=$1`, site); err != nil {
		t.Fatal(err)
	}
	base := "/api/v1/sites/" + site.String()
	uploadWebsiteFixture(t, client, base+"/static-packages", map[string]string{"invalid.txt": "invalid"}, 422)
	first := uploadWebsiteFixture(t, client, base+"/static-packages", map[string]string{"dist/index.html": "v1", "dist/images/file.txt": "v1 asset"}, 201, true)
	if first.Theme != nil || first.ArtifactKind != "static_package" {
		t.Fatal(first)
	}
	_, raw := adminRequest(t, client, "POST", base+"/builds/"+first.ID+"/preview-links", nil, 201)
	var link struct {
		URL string `json:"url"`
	}
	decodeJSONBody(t, raw, &link)
	jar, _ := cookiejar.New(nil)
	preview := http.Client{Jar: jar, Timeout: 3 * time.Second}
	r, err := preview.Get(link.URL)
	if err != nil {
		t.Fatal(err)
	}
	r.Body.Close()
	r, err = preview.Get(strings.Split(link.URL, "/__preview__/")[0] + "/images/file.txt")
	if err != nil {
		t.Fatal(err)
	}
	data, _ := io.ReadAll(r.Body)
	r.Body.Close()
	if r.StatusCode != 200 || string(data) != "v1 asset" {
		t.Fatal("wrong media", r.StatusCode, string(data))
	}
	previewOrigin := strings.Split(link.URL, "/__preview__/")[0]
	for path, want := range map[string]int{"/dashboard/profile": 200, "/api/testing": 404, "/assets/missing": 404, "/missing.js": 404} {
		req, err := http.NewRequest(http.MethodGet, previewOrigin+path, nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Accept", "text/html")
		result, err := preview.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		result.Body.Close()
		if result.StatusCode != want {
			t.Fatalf("%s=%d", path, result.StatusCode)
		}
	}
	adminRequest(t, client, "POST", base+"/builds/"+first.ID+"/preview-close", nil, 204)
	releases := base + "/releases"
	_, raw = adminRequest(t, client, "POST", releases, map[string]any{"buildId": first.ID}, 201)
	var live releaseDTO
	decodeJSONBody(t, raw, &live)
	if live.Theme != nil || live.ArtifactKind != "static_package" {
		t.Fatal(live)
	}
	assertManagedPublicationCoherent(t, env, site, root, live.ID)
	second := uploadWebsiteFixture(t, client, base+"/static-packages", map[string]string{"index.html": "v2"}, 201)
	adminRequest(t, client, "POST", releases, map[string]any{"buildId": second.ID}, 201)
	adminRequest(t, client, "POST", releases+"/"+live.ID.String()+"/rollback", nil, 200)
	assertManagedPublicationCoherent(t, env, site, root, live.ID)
	root.mu.Lock()
	root.current.OriginalSiteRestorable = true
	root.mu.Unlock()
	adminRequest(t, client, "POST", releases+"/restore-original", map[string]any{"expectedReleaseId": uuid.NewString()}, 409)
	adminRequest(t, client, "POST", releases+"/restore-original", map[string]any{"expectedReleaseId": live.ID}, 204)
	assertManagedPublicationCoherent(t, env, site, root, uuid.Nil)
	adminRequest(t, client, "GET", base+"/release", nil, 404)
	adminRequest(t, client, "POST", releases+"/"+live.ID.String()+"/rollback", nil, 200)
	assertManagedPublicationCoherent(t, env, site, root, live.ID)
}

func TestThemeDeploymentLocksRequestedRevisionAndReplaysReceipt(t *testing.T) {
	env, client, site, root, seed := managedPublicationWorld(t)
	base := "/api/v1/sites/" + site.String()
	body := map[string]any{"requestId": uuid.NewString(), "themeId": "retry-fixture-theme", "themeVersion": "1.0.0", "themeSelectionRevision": 1}
	_, raw := adminRequest(t, client, "POST", base+"/releases/from-theme", body, 202)
	var build buildDTO
	decodeJSONBody(t, raw, &build)
	_, raw = adminRequest(t, client, "POST", base+"/releases/from-theme", body, 202)
	var retry buildDTO
	decodeJSONBody(t, raw, &retry)
	if build.ID != retry.ID || build.DeploymentStatus != "waiting" {
		t.Fatal(build, retry)
	}
	body["requestId"] = uuid.NewString()
	body["themeSelectionRevision"] = 2
	adminRequest(t, client, "POST", base+"/releases/from-theme", body, 412)
	// A different action won the site before our task finished building.
	newer := seed("later")
	_, raw = adminRequest(t, client, "POST", base+"/releases", map[string]any{"buildId": newer}, 201)
	var active releaseDTO
	decodeJSONBody(t, raw, &active)
	if _, err := env.pool.Exec(t.Context(), `UPDATE site_builds requested SET status='succeeded',artifact_path=source.artifact_path,input_digests=source.input_digests FROM site_builds source WHERE source.id=$2 AND requested.id=$1`, build.ID, newer); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan struct{})
	go func() { defer close(done); root.manager.RunDeployments(ctx, false) }()
	t.Cleanup(func() { cancel(); <-done })
	var status string
	deadline := time.Now().Add(7 * time.Second)
	for time.Now().Before(deadline) {
		if err := env.pool.QueryRow(t.Context(), `SELECT deployment_status FROM site_builds WHERE id=$1`, build.ID).Scan(&status); err != nil {
			t.Fatal(err)
		}
		if status == "failed" {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if status != "failed" {
		t.Fatal(fmt.Sprintf("deployment state %s", status))
	}
	assertManagedPublicationCoherent(t, env, site, root, active.ID)
}

func TestRealThemeDirectDeploymentSurvivesReceiptRefresh(t *testing.T) {
	theme := testThemeRoot(t)
	var manager *publish.Manager
	env, _, _ := setupPublishWithContract(t, nil, func(cfg *Config, _ *testEnv) { manager = cfg.Publisher.(*publish.Manager) })
	actor, token, csrf := env.createUserSession("delivery-owner")
	client := env.clientFor(token, csrf)
	site := createSite(t.Context(), t, env, "direct-theme", "Direct Theme", "", "en-US", actor.ID)
	id, version := themeIDAt(t, theme), themeVersionAt(t, theme)
	registerThemeDir(t, env, theme)
	selectThemeForSite(t, client, site.Site.ID, id, version)
	path := "/api/v1/sites/" + site.Site.ID.String()
	intent := map[string]any{"requestId": uuid.NewString(), "themeId": id, "themeVersion": version, "themeSelectionRevision": 1}
	_, raw := adminRequest(t, client, "POST", path+"/releases/from-theme", intent, 202)
	var receipt buildDTO
	decodeJSONBody(t, raw, &receipt)
	waitForBuildSucceeded(t, client, site.Site.ID, receipt.ID)
	// Start the coordinator after the HTTP request and build both finished.
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan struct{})
	go func() { defer close(done); manager.RunDeployments(ctx, true) }()
	t.Cleanup(func() { cancel(); <-done })
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); {
		_, raw = adminRequest(t, client, "GET", path+"/builds/"+receipt.ID, nil, 200)
		var job buildDTO
		decodeJSONBody(t, raw, &job)
		if job.DeploymentStatus == "live" {
			if job.DeploymentReleaseID == nil {
				t.Fatal("missing release receipt")
			}
			live := getCurrentRelease(t, client, site.Site.ID)
			if live.ID != *job.DeploymentReleaseID || live.BuildID.String() != receipt.ID {
				t.Fatal("wrong activation")
			}
			if !strings.Contains(fetchPublished(t, currentOriginURL(t, client, site.Site.ID), "/"), "Direct Theme") {
				t.Fatal("directly deployed build is not serving")
			}
			return
		}
		if job.DeploymentStatus == "failed" || job.DeploymentStatus == "interrupted" {
			t.Fatal(job.DeploymentStatus)
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatal("deployment did not finish")
}
