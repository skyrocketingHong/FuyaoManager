package caddymanage

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/publicationmedia"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/staticpackage"
)

func TestStaticPackageActivationAndCrossKindRollback(t *testing.T) {
	f, theme := setupPublication(t)
	pub := f.reg.Publication
	id := uuid.NewString()
	dir := filepath.Join(pub.ReleasesRoot, pub.SiteID, id)
	if err := os.MkdirAll(filepath.Join(dir, "images"), 0700); err != nil {
		t.Fatal(err)
	}
	for name, value := range map[string]string{"index.html": "from-zip", "images/site.txt": "zip-media"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(value), 0600); err != nil {
			t.Fatal(err)
		}
	}
	identity, err := staticpackage.Inspect(t.Context(), dir, false)
	if err != nil {
		t.Fatal(err)
	}
	doc, _ := json.Marshal(staticpackage.Release{Contract: staticpackage.Contract, SchemaVersion: 1, SiteID: pub.SiteID, ReleaseID: id, Identity: identity, Reasons: []string{"manual"}})
	if err = os.WriteFile(filepath.Join(dir, "release.json"), doc, 0600); err != nil {
		t.Fatal(err)
	}
	request := Request{Operation: "release", SiteKey: theme.SiteKey, ExpectedDigest: theme.ExpectedDigest, SiteID: pub.SiteID, ReleaseID: id, ManifestDigest: Digest(doc)}
	adopt(t, f)
	if _, err = f.engine.Run(t.Context(), request); err == nil {
		t.Fatal("static package was not authorized")
	}
	f.reg.Publication.AllowStaticPackage = true
	reg, _ := json.Marshal(f.reg)
	if err = os.WriteFile(filepath.Join(f.engine.registryRoot, f.reg.SiteKey+".json"), reg, 0600); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(dir, "index.html"), []byte("changed"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err = f.engine.Run(t.Context(), request); err == nil {
		t.Fatal("accepted mutated site tree")
	}
	if err = os.WriteFile(filepath.Join(dir, "index.html"), []byte("from-zip"), 0600); err != nil {
		t.Fatal(err)
	}
	result, err := f.engine.Run(t.Context(), request)
	if err != nil {
		t.Fatal(err)
	}
	theme.ExpectedDigest = result.SourceDigest
	result, err = f.engine.Run(t.Context(), theme)
	if err != nil {
		t.Fatal(err)
	}
	request.ExpectedDigest = result.SourceDigest
	result, err = f.engine.Run(t.Context(), request)
	if err != nil || result.PublishedReleaseID != id {
		t.Fatal(result, err)
	}
	asset, err := os.ReadFile(filepath.Join(f.engine.publicationRoot(f.reg.SiteKey, id), "site", "images", "site.txt"))
	if err != nil || string(asset) != "zip-media" {
		t.Fatal(string(asset), err)
	}
}

func TestRealCaddyReadsUploadedWebsiteAndRollsBack(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("publication sources require a non-root service UID")
	}
	input, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	releases, builds := filepath.Join(input, "releases"), filepath.Join(input, "builds")
	f := startEntranceCaddy(t, func(cfg *entrancePolicy) {
		cfg.AllowedThemes = []string{"fixture"}
		cfg.AllowStaticPackage = true
		cfg.SourceUID = uint32(os.Geteuid())
		cfg.ReleasesRoot = releases
		cfg.BuildsRoot = builds
	})
	site := uuid.NewString()
	key := ManagedSiteKey("static", site)
	candidate := f.run(t, Request{Operation: "entrance-candidate", SiteKey: f.initialSite.ID, SiteID: site})
	f.run(t, Request{Operation: "entrance-adopt", SiteKey: f.initialSite.ID, SiteID: site, ExpectedDigest: candidate.SourceDigest})
	state := f.run(t, Request{Operation: "adopt", SiteKey: key, ExpectedDigest: candidate.SourceDigest})
	host := "upload.example.test"
	state = f.apply(t, key, state, Entrance{Enabled: true, Hosts: []string{host}, Listener: "web"})
	readStatus := func(path, expected string, status int) {
		t.Helper()
		req, err := http.NewRequestWithContext(f.ctx, "GET", fmt.Sprintf("http://127.0.0.1:%d%s", f.port, path), nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Accept", "text/html")
		req.Host = host
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		data, err := io.ReadAll(res.Body)
		if res.StatusCode != status || err != nil || (status == 200 && string(data) != expected) {
			t.Fatalf("GET %s = %d %q: %v", path, res.StatusCode, data, err)
		}
	}
	read := func(path, expected string) { t.Helper(); readStatus(path, expected, 200) }
	staticID := uuid.NewString()
	dir := filepath.Join(releases, site, staticID)
	if err = os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	var archive bytes.Buffer
	writer := zip.NewWriter(&archive)
	for name, data := range map[string]string{"index.html": "package", "images/a.txt": "package asset"} {
		file, err := writer.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = io.WriteString(file, data); err != nil {
			t.Fatal(err)
		}
	}
	if err = writer.Close(); err != nil {
		t.Fatal(err)
	}
	identity, err := staticpackage.Extract(t.Context(), bytes.NewReader(archive.Bytes()), int64(archive.Len()), dir)
	if err != nil {
		t.Fatal(err)
	}
	doc, _ := json.Marshal(staticpackage.Release{SPAFallback: true, Contract: staticpackage.Contract, SchemaVersion: 1, SiteID: site, ReleaseID: staticID, Identity: identity, Reasons: []string{"manual"}})
	if err = os.WriteFile(filepath.Join(dir, "release.json"), doc, 0600); err != nil {
		t.Fatal(err)
	}
	request := Request{Operation: "release", SiteKey: key, SiteID: site, ReleaseID: staticID, ExpectedDigest: state.SourceDigest, ManifestDigest: Digest(doc)}
	state = f.run(t, request)
	read("/", "package")
	read("/images/a.txt", "package asset")
	read("/dashboard/profile", "package")
	readStatus("/api/does-not-exist", "", 404)
	readStatus("/assets/absent", "", 404)
	readStatus("/bundle.js", "", 404)
	themeID := uuid.NewString()
	dir = filepath.Join(releases, site, themeID)
	if err = os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	meta := []byte(fmt.Sprintf(`{"contract":"fuyao.theme.release/v1","schemaVersion":1,"releaseId":%q,"theme":{"id":"fixture","version":"1.0.0"}}`, themeID))
	for name, data := range map[string][]byte{"index.html": []byte("theme"), "release.json": meta} {
		if err = os.WriteFile(filepath.Join(dir, name), data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	media := filepath.Join(builds, themeID, "publication-media")
	if err = os.MkdirAll(filepath.Dir(media), 0700); err != nil {
		t.Fatal(err)
	}
	empty := filepath.Join(input, "content")
	if err = os.Mkdir(empty, 0700); err != nil {
		t.Fatal(err)
	}
	mediaDigest, err := publicationmedia.Freeze(empty, media, uuid.MustParse(site), uuid.MustParse(themeID))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = publicationmedia.Remove(builds) })
	state = f.run(t, Request{Operation: "release", SiteKey: key, SiteID: site, ReleaseID: themeID, ExpectedDigest: state.SourceDigest, ManifestDigest: Digest(meta), MediaManifestDigest: mediaDigest})
	read("/", "theme")
	request.ExpectedDigest = state.SourceDigest
	state = f.run(t, request)
	read("/", "package")
	read("/images/a.txt", "package asset")
	observation := f.run(t, Request{Operation: "inspect", SiteKey: key})
	if !observation.OriginalSiteRestorable {
		t.Fatal("original site missing after publication")
	}
	origin := f.run(t, Request{Operation: "release-original", SiteID: site, SiteKey: key, ExpectedDigest: state.SourceDigest, ReleaseID: staticID})
	if origin.PublishedReleaseID != "" {
		t.Fatal("restoration retained a release ID")
	}
	read("/", "original website")
	request.ExpectedDigest = origin.SourceDigest
	f.run(t, request)
	read("/", "package")
	t.Cleanup(func() { _ = publicationmedia.Remove(f.engine.stateRoot) })
}

func TestLiveOriginalTakeoverPreservesBytesAndRejectsChangedSource(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("requires non-root source UID")
	}
	base, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	releases, builds := filepath.Join(base, "releases"), filepath.Join(base, "builds")
	f := startEntranceCaddy(t, func(c *entrancePolicy) {
		c.AllowStaticPackage = true
		c.ReleasesRoot = releases
		c.BuildsRoot = builds
		c.SourceUID = uint32(os.Geteuid())
	})
	site, id := uuid.NewString(), uuid.NewString()
	key := ManagedSiteKey("static", site)
	candidate := f.run(t, Request{Operation: "entrance-candidate", SiteKey: f.initialSite.ID, SiteID: site})
	f.run(t, Request{Operation: "entrance-adopt", SiteKey: f.initialSite.ID, SiteID: site, ExpectedDigest: candidate.SourceDigest})
	state := f.run(t, Request{Operation: "adopt", SiteKey: key, ExpectedDigest: candidate.SourceDigest})
	online := f.run(t, Request{Operation: "original-snapshot", SiteKey: key, ExpectedDigest: state.SourceDigest, SiteID: site})
	dest := filepath.Join(releases, site, id)
	if err = os.MkdirAll(filepath.Dir(dest), 0755); err != nil {
		t.Fatal(err)
	}
	snapshot, err := staticpackage.SnapshotOriginal(t.Context(), online.OriginalRoot, dest)
	if err != nil || snapshot.TreeDigest != online.OriginalDigest {
		t.Fatal(snapshot, err)
	}
	metadata, err := json.Marshal(staticpackage.Release{Contract: staticpackage.Contract, SchemaVersion: 1, SiteID: site, ReleaseID: id, Identity: snapshot, Reasons: []string{"manual"}})
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(dest, "release.json"), metadata, 0600); err != nil {
		t.Fatal(err)
	}
	request := Request{Operation: "release", SiteKey: key, SiteID: site, ReleaseID: id, ExpectedDigest: state.SourceDigest, ManifestDigest: Digest(metadata), OriginalDigest: online.OriginalDigest}
	index := filepath.Join(online.OriginalRoot, "index.html")
	write := func(body string) {
		t.Helper()
		if err := os.WriteFile(index, []byte(body), 0640); err != nil {
			t.Fatal(err)
		}
	}
	read := func(want string) {
		t.Helper()
		req, err := http.NewRequestWithContext(f.ctx, "GET", fmt.Sprintf("http://127.0.0.1:%d/", f.port), nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Host = "old.example.test"
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		body, err := io.ReadAll(res.Body)
		if err != nil || res.StatusCode != 200 || string(body) != want {
			t.Fatal(res.StatusCode, string(body), err)
		}
	}
	write("changing source")
	if _, err = f.engine.Run(f.ctx, request); err == nil {
		t.Fatal("switched changed source")
	}
	read("changing source")
	write("original website")
	applied := f.run(t, request)
	write("updated outside the platform")
	read("original website")
	f.run(t, Request{Operation: "release-original", SiteKey: key, SiteID: site, ReleaseID: id, ExpectedDigest: applied.SourceDigest})
	read("updated outside the platform")
}
