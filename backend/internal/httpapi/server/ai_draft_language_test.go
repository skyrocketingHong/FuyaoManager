package server

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

func TestModelDraftsUsePageLanguageAndCameraFacts(t *testing.T) {
	w := newWorkspaceTestWorld(t)
	requests := make(chan string, 2)
	provider := httptest.NewServer(http.HandlerFunc(func(out http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/custom/v1/messages" {
			t.Errorf("provider URL path %s", r.URL.Path)
		}
		raw, err := io.ReadAll(r.Body)
		if err != nil {
			t.Error(err)
		}
		requests <- string(raw)
		text := `{"description":"概述","tags":["技术"]}`
		if strings.Contains(string(raw), "photo library") {
			text = `{"title":"Photo","description":"A boat","alt":"A moored boat"}`
		}
		_ = json.NewEncoder(out).Encode(map[string]any{"content": []any{map[string]string{"type": "text", "text": text}}})
	}))
	defer provider.Close()
	config := fmt.Sprintf("services:\n  ai:\n    format: anthropic\n    baseUrl: %s/custom/v1\n    model: fixture\n", provider.URL)
	workspaceWrite(t, filepath.Join(w.library.ConfigRoot(content.PlatformScopeID), "site.yaml"), []byte(config))
	root := w.library.ContentRoot(content.PlatformScopeID)
	workspaceWrite(t, filepath.Join(root, "albums/metadata/2025.json"), []byte(`{"year":2025,"photos":[{"filename":"harbour","path":"2025/harbour.jpeg","make":"Test","lensModel":"Prime 35","iso":800,"aperture":2.5,"exposureTime":0.01,"variants":[{"width":1200,"path":"unused.jpg"},{"width":600,"path":"small.jpg"}]}]}`))
	workspaceWrite(t, filepath.Join(root, "albums/thumbnails/small.jpg"), tinyJPEGBytes)
	workspaceRequest(t, w.client, "POST", "/api/v1/ai/draft-post", map[string]any{"body": "An English article", "language": "zh-CN"}, "", 200)
	if raw := <-requests; !strings.Contains(raw, "Simplified Chinese (zh-CN)") {
		t.Fatal("article request lost the current locale")
	}
	workspaceRequest(t, w.client, "POST", "/api/v1/ai/describe-photo", map[string]any{"year": "2025", "filename": "harbour", "language": "en-US"}, "", 200)
	raw := <-requests
	for _, want := range []string{"English (en-US)", "lens: Prime 35", "ISO: 800", "aperture: f/2.5", "exposure: 0.01 s"} {
		if !strings.Contains(raw, want) {
			t.Errorf("missing photo context %q", want)
		}
	}
}

func TestModelActionsReportInvalidProviderResponse(t *testing.T) {
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `{"provider_diagnostic":"private upstream detail"}`)
	}))
	defer provider.Close()
	library, err := content.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	settings := fmt.Sprintf("services:\n  ai:\n    format: anthropic\n    baseUrl: %s/v1\n    model: fixture\n", provider.URL)
	workspaceWrite(t, filepath.Join(library.ConfigRoot(content.PlatformScopeID), "site.yaml"), []byte(settings))
	root := library.ContentRoot(content.PlatformScopeID)
	workspaceWrite(t, filepath.Join(root, "albums/metadata/2025.json"), []byte(`{"year":2025,"photos":[{"filename":"harbour","path":"2025/harbour.jpeg","variants":[{"width":600,"path":"small.jpg"}]}]}`))
	workspaceWrite(t, filepath.Join(root, "albums/thumbnails/small.jpg"), tinyJPEGBytes)
	_, _, digest, err := library.GetSiteConfig(content.PlatformScopeID)
	if err != nil {
		t.Fatal(err)
	}
	api := &API{content: library, platformScope: true}
	admin := store.AuthSession{User: model.User{PlatformRole: model.PlatformRoleAdmin}}
	for _, tc := range []struct {
		path, body string
		handler    authedHandler
	}{
		{"/api/v1/content/ai/test", "", api.handleTestPlatformAI},
		{"/api/v1/ai/draft-post", `{"body":"article"}`, api.handleDraftPost},
		{"/api/v1/ai/describe-photo", `{"year":"2025","filename":"harbour"}`, api.handleDescribePhoto},
	} {
		t.Run(tc.path, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(tc.body))
			r.Header.Set("If-Match", `"`+digest+`"`)
			r.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			tc.handler(w, r, admin)
			var problem struct{ Code string }
			if w.Code != http.StatusBadGateway || json.Unmarshal(w.Body.Bytes(), &problem) != nil || problem.Code != "ai_response_invalid" || strings.Contains(w.Body.String(), "private upstream detail") {
				t.Fatalf("got HTTP %d %s", w.Code, w.Body.String())
			}
		})
	}
}
