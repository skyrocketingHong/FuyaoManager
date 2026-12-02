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

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestAnthropicMessagesEndpoints(t *testing.T) {
	previous := http.DefaultTransport
	t.Cleanup(func() { http.DefaultTransport = previous })
	for _, tt := range []struct{ baseURL, endpoint string }{
		{"https://open.bigmodel.cn/api/anthropic/", "https://open.bigmodel.cn/api/anthropic/messages"},
		{"https://open.bigmodel.cn/api/anthropic/v1", "https://open.bigmodel.cn/api/anthropic/v1/messages"},
		{"https://custom.example/api/anthropic", "https://custom.example/api/anthropic/messages"},
		{"https://open.bigmodel.cn/custom", "https://open.bigmodel.cn/custom/messages"},
	} {
		t.Run(tt.baseURL, func(t *testing.T) {
			count := 0
			http.DefaultTransport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
				count++
				if r.URL.String() != tt.endpoint {
					t.Errorf("endpoint = %q, want %q", r.URL, tt.endpoint)
				}
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"content":[{"type":"text","text":"OK"}]}`))}, nil
			})
			cfg := Config{Format: FormatAnthropic, BaseURL: tt.baseURL, Model: "example"}
			if out, err := cfg.Complete(context.Background(), Request{Prompt: "Reply with OK."}); err != nil || out != "OK" || count != 1 {
				t.Fatalf("out = %q, err = %v, calls = %d", out, err, count)
			}
		})
	}
}

func TestCompletionResponseShape(t *testing.T) {
	for _, tt := range []struct {
		name   string
		format Format
		body   string
		valid  bool
	}{
		{"anthropic provider error", FormatAnthropic, `{"success":false,"code":500,"msg":"404 NOT_FOUND"}`, false},
		{"anthropic null content", FormatAnthropic, `{"content":null}`, false},
		{"openai no choices", FormatOpenAI, `{"choices":[]}`, false},
		{"openai missing message", FormatOpenAI, `{"choices":[{"finish_reason":"stop"}]}`, false},
		{"invalid JSON", FormatAnthropic, `{"content":`, false},
		{"anthropic empty content", FormatAnthropic, `{"content":[]}`, true},
		{"anthropic thinking only", FormatAnthropic, `{"content":[{"type":"thinking","thinking":"example"}]}`, true},
		{"openai empty text", FormatOpenAI, `{"choices":[{"message":{"content":null}}]}`, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				_, _ = io.WriteString(w, tt.body)
			}))
			defer server.Close()
			cfg := Config{Format: tt.format, BaseURL: server.URL, Model: "example"}
			out, err := cfg.Complete(context.Background(), Request{Prompt: "Reply with OK."})
			var wantErr error
			if !tt.valid {
				wantErr = ErrInvalidResponse
			}
			if !errors.Is(err, wantErr) || out != "" {
				t.Errorf("out = %q, err = %v, want %v", out, err, wantErr)
			}
		})
	}
}

func TestInterruptedResponseIsUnavailable(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Length", "100")
		_, _ = io.WriteString(w, `{"content":`)
	}))
	defer server.Close()
	cfg := Config{Format: FormatAnthropic, BaseURL: server.URL, Model: "example"}
	if _, err := cfg.Complete(context.Background(), Request{Prompt: "Reply with OK."}); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("interrupted response: %v", err)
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
