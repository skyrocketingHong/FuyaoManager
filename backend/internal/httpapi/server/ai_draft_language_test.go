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
