package aiproxy

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// TestOpenAIRequestShapeAndReply checks the OpenAI-format call: the endpoint,
// the bearer key, the image as a data URL and the reply text.
func TestOpenAIRequestShapeAndReply(t *testing.T) {
	var got struct {
		Path      string
		Auth      string
		Body      map[string]any
		Format    string
		MaxTokens float64
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got.Path, got.Auth = r.URL.Path, r.Header.Get("Authorization")
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &got.Body)
		got.Format, _ = got.Body["response_format"].(map[string]any)["type"].(string)
		if v, ok := got.Body["max_tokens"].(float64); ok {
			got.MaxTokens = v
		}
		_, _ = io.WriteString(w, `{"choices":[{"message":{"content":"  {\"title\":\"Harbour\"}  "}}]}`)
	}))
	defer server.Close()
	cfg := Config{Format: FormatOpenAI, BaseURL: server.URL + "/v1", Model: "gpt-x", APIKey: "sk-test"}
	image := Image{Data: []byte{0xff, 0xd8, 0xff}, MediaType: "image/jpeg"}
	out, err := cfg.Complete(context.Background(), Request{
		System: "You caption photos.", Prompt: "Caption this.", Images: []Image{image}, MaxTokens: 400, JSON: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if out != `{"title":"Harbour"}` {
		t.Fatalf("reply text not trimmed or wrong: %q", out)
	}
	if got.Path != "/v1/chat/completions" || got.Auth != "Bearer sk-test" || got.Format != "json_object" || got.MaxTokens != 400 {
		t.Fatalf("wrong request: %+v", got)
	}
	messages := got.Body["messages"].([]any)
	system := messages[0].(map[string]any)
	user := messages[1].(map[string]any)
	content := user["content"].([]any)
	// The task text comes first, the image after it.
	textPart := content[0].(map[string]any)
	imagePart := content[1].(map[string]any)
	want := "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(image.Data)
	if system["role"] != "system" || user["role"] != "user" || textPart["text"] != "Caption this." ||
		imagePart["type"] != "image_url" || imagePart["image_url"].(map[string]any)["url"] != want {
		t.Fatalf("wrong messages: %v", messages)
	}
}

// TestAnthropicRequestShapeAndReply checks the Anthropic-format call: the
// endpoint, the two headers, the base64 image source and the text parts.
func TestAnthropicRequestShapeAndReply(t *testing.T) {
	var got struct {
		Path    string
		Key     string
		Version string
		Body    map[string]any
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got.Path, got.Key, got.Version = r.URL.Path, r.Header.Get("x-api-key"), r.Header.Get("anthropic-version")
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &got.Body)
		_, _ = io.WriteString(w, `{"content":[{"type":"text","text":"A "},{"type":"text","text":"caption"}]}`)
	}))
	defer server.Close()
	cfg := Config{Format: FormatAnthropic, BaseURL: server.URL + "/v1/", Model: "claude-x", APIKey: "ak-test"}
	out, err := cfg.Complete(context.Background(), Request{System: "Caption.", Prompt: "This.", Images: []Image{{Data: []byte("img"), MediaType: "image/webp"}}})
	if err != nil {
		t.Fatal(err)
	}
	if out != "A caption" {
		t.Fatalf("reply: %q", out)
	}
	if got.Path != "/v1/messages" || got.Key != "ak-test" || got.Version != "2023-06-01" {
		t.Fatalf("wrong request line: %+v", got)
	}
	if got.Body["system"] != "Caption." || got.Body["max_tokens"].(float64) != 1024 {
		t.Fatalf("wrong body: %v", got.Body)
	}
	messages := got.Body["messages"].([]any)
	content := messages[0].(map[string]any)["content"].([]any)
	source := content[0].(map[string]any)["source"].(map[string]any)
	if source["type"] != "base64" || source["media_type"] != "image/webp" || source["data"] != base64.StdEncoding.EncodeToString([]byte("img")) {
		t.Fatalf("wrong image source: %v", source)
	}
}

// TestProviderFailuresCarryNoSecrets checks that a refused or unreachable
// provider yields a typed error that carries neither the key nor its body.
func TestProviderFailuresCarryNoSecrets(t *testing.T) {
	rejecting := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = io.WriteString(w, `{"error":"invalid api key sk-secret"}`)
	}))
	defer rejecting.Close()
	cfg := Config{Format: FormatOpenAI, BaseURL: rejecting.URL, Model: "m", APIKey: "sk-secret"}
	_, err := cfg.Complete(context.Background(), Request{Prompt: "x"})
	var rejected *ErrRejected
	if !errors.As(err, &rejected) || rejected.Status != 401 {
		t.Fatalf("refusal not typed: %v", err)
	}
	if strings.Contains(err.Error(), "sk-secret") {
		t.Fatal("the key leaked through the error")
	}
	cfg.BaseURL = rejecting.URL
	rejecting.Close()
	if _, err = cfg.Complete(context.Background(), Request{Prompt: "x"}); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("unreachable provider not reported as unavailable: %v", err)
	}
	if _, err = (Config{}).Complete(context.Background(), Request{}); err == nil || strings.Contains(err.Error(), "sk-") {
		t.Fatalf("unconfigured proxy: %v", err)
	}
}
