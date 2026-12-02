// Package aiproxy calls a chat model on the administrator's behalf. The
// console never sees the provider's API key: the backend holds it, builds
// the request for the configured API format and returns only the model's
// text. Two request formats are supported: OpenAI's chat completions and
// Anthropic's messages, both by their documented HTTP shape.
package aiproxy

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Format names a provider's request shape.
type Format string

const (
	FormatOpenAI    Format = "openai"
	FormatAnthropic Format = "anthropic"
)

// ValidFormat reports whether a format is one this package can call.
func ValidFormat(format string) bool {
	return format == string(FormatOpenAI) || format == string(FormatAnthropic)
}

// Config is one configured model: where it lives, which model to call and
// the key to present. BaseURL is the API root without a trailing slash.
type Config struct {
	Format  Format
	BaseURL string
	Model   string
	APIKey  string
}

// Image is a picture handed to a vision model, as the bytes and media type
// of a generated derivative (a thumbnail) rather than the original.
type Image struct {
	Data      []byte
	MediaType string
}

// Request is what the console asks of the model.
type Request struct {
	// System is the standing instruction; Prompt is the task for this call.
	System string
	Prompt string
	// Images are attached as the user's illustration, in order.
	Images []Image
	// MaxTokens bounds the answer; JSON asks for a JSON object back.
	MaxTokens int
	JSON      bool
}

// ErrUnavailable wraps transport and provider failures without carrying the
// key or the full provider response to the browser.
var ErrUnavailable = errors.New("the model service could not be reached")

// ErrInvalidResponse reports a successful HTTP response that does not match
// the configured model API format.
var ErrInvalidResponse = errors.New("the model service returned an invalid response for the configured API format")

// ErrRejected reports the provider refused the call (bad key, unknown model,
// content refusal); Status is its HTTP status.
type ErrRejected struct{ Status int }

func (e *ErrRejected) Error() string {
	return fmt.Sprintf("the model service rejected the request (HTTP %d)", e.Status)
}

// Complete performs one chat completion and returns the model's text.
func (c Config) Complete(ctx context.Context, r Request) (string, error) {
	if !ValidFormat(string(c.Format)) || c.BaseURL == "" || c.Model == "" {
		return "", errors.New("the model service is not configured")
	}
	var (
		endpoint string
		body     any
		headers  = map[string]string{"Content-Type": "application/json", "Accept": "application/json"}
	)
	baseURL := strings.TrimSuffix(c.BaseURL, "/")
	switch c.Format {
	case FormatOpenAI:
		endpoint = baseURL + "/chat/completions"
		body = openAIRequest(c.Model, r)
		headers["Authorization"] = "Bearer " + c.APIKey
	case FormatAnthropic:
		endpoint = baseURL + "/messages"
		body = anthropicRequest(c.Model, r)
		headers["x-api-key"] = c.APIKey
		headers["anthropic-version"] = "2023-06-01"
	}
	raw, err := json.Marshal(body)
	if err != nil {
		return "", err
	}
	parsed, err := url.Parse(endpoint)
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.Host == "" {
		return "", errors.New("the model service address is not a valid URL")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(raw))
	if err != nil {
		return "", err
	}
	for name, value := range headers {
		req.Header.Set(name, value)
	}
	client := &http.Client{Timeout: 120 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error {
		return http.ErrUseLastResponse
	}}
	res, err := client.Do(req)
	if err != nil {
		return "", ErrUnavailable
	}
	defer res.Body.Close()
	// A provider's error body can echo the request; only its status travels.
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 64<<10))
		return "", &ErrRejected{Status: res.StatusCode}
	}
	const maxResponseBytes = 8 << 20
	response, err := io.ReadAll(io.LimitReader(res.Body, maxResponseBytes+1))
	if err != nil {
		return "", ErrUnavailable
	}
	if len(response) > maxResponseBytes {
		return "", ErrInvalidResponse
	}
	switch c.Format {
	case FormatOpenAI:
		var payload struct {
			Choices []struct {
				Message *struct {
					Content string `json:"content"`
				} `json:"message"`
			} `json:"choices"`
		}
		if json.Unmarshal(response, &payload) != nil || len(payload.Choices) == 0 || payload.Choices[0].Message == nil {
			return "", ErrInvalidResponse
		}
		return strings.TrimSpace(payload.Choices[0].Message.Content), nil
	case FormatAnthropic:
		var payload struct {
			Content []struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"content"`
		}
		if json.Unmarshal(response, &payload) != nil || payload.Content == nil {
			return "", ErrInvalidResponse
		}
		var text strings.Builder
		for _, part := range payload.Content {
			if part.Type == "text" {
				text.WriteString(part.Text)
			}
		}
		return strings.TrimSpace(text.String()), nil
	}
	return "", ErrUnavailable
}

func openAIRequest(model string, r Request) any {
	content := []any{}
	if r.Prompt != "" {
		content = append(content, map[string]any{"type": "text", "text": r.Prompt})
	}
	for _, image := range r.Images {
		content = append(content, map[string]any{
			"type":      "image_url",
			"image_url": map[string]any{"url": "data:" + image.MediaType + ";base64," + encode(image.Data)},
		})
	}
	messages := []any{}
	if r.System != "" {
		messages = append(messages, map[string]any{"role": "system", "content": r.System})
	}
	messages = append(messages, map[string]any{"role": "user", "content": content})
	body := map[string]any{"model": model, "messages": messages}
	if r.MaxTokens > 0 {
		body["max_tokens"] = r.MaxTokens
	}
	if r.JSON {
		body["response_format"] = map[string]any{"type": "json_object"}
	}
	return body
}

func anthropicRequest(model string, r Request) any {
	content := []any{}
	for _, image := range r.Images {
		content = append(content, map[string]any{
			"type": "image",
			"source": map[string]any{
				"type":       "base64",
				"media_type": image.MediaType,
				"data":       encode(image.Data),
			},
		})
	}
	if r.Prompt != "" {
		content = append(content, map[string]any{"type": "text", "text": r.Prompt})
	}
	if len(content) == 0 {
		content = append(content, map[string]any{"type": "text", "text": " "})
	}
	body := map[string]any{"model": model, "max_tokens": maxOf(r.MaxTokens, 1024), "messages": []any{
		map[string]any{"role": "user", "content": content},
	}}
	if r.System != "" {
		body["system"] = r.System
	}
	return body
}

func encode(data []byte) string { return base64.StdEncoding.EncodeToString(data) }

func maxOf(a, b int) int {
	if a > b {
		return a
	}
	return b
}
