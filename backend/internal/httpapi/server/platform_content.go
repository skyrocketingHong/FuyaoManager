package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/aiproxy"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

type contentTarget struct {
	ID      uuid.UUID
	CanEdit bool
}

type postContentDTO struct {
	content.Post
	CanEdit bool `json:"canEdit"`
}

func (a *API) contentTarget(w http.ResponseWriter, r *http.Request, auth store.AuthSession, write bool) (contentTarget, bool) {
	var target contentTarget
	if a.platformScope {
		target = contentTarget{ID: content.PlatformScopeID, CanEdit: auth.User.PlatformRole == model.PlatformRoleAdmin}
	} else {
		id, ok := parseSiteID(w, r)
		if !ok {
			return target, false
		}
		rec, err := a.store.Sites.GetForUser(r.Context(), id, auth.User.ID)
		if err != nil {
			writeSiteLookupError(w, err)
			return target, false
		}
		target = contentTarget{ID: id, CanEdit: rec.Role == model.RoleOwner || rec.Role == model.RoleEditor}
		if write && !target.CanEdit {
			httprequest.WriteProblem(w, http.StatusForbidden, "forbidden", "Only owners and editors may change site content.")
			return target, false
		}
		if category := contentCategory(r.URL.Path); category != "" {
			if guard, ok := a.content.(interface {
				RequireContentWrite(context.Context, uuid.UUID, string) error
			}); ok {
				if err := guard.RequireContentWrite(r.Context(), id, category); err != nil {
					if !errors.Is(err, content.ErrShared) || write {
						writeContentError(w, err, "Cannot resolve the content source.")
						return target, false
					}
					target.CanEdit = false
				}
			}
		}
	}
	if write && !target.CanEdit {
		httprequest.WriteProblem(w, http.StatusForbidden, "forbidden", "The current account may read this content but cannot change it.")
		return target, false
	}
	return target, true
}

func (a *API) platformContentRoute(handler func(*API, http.ResponseWriter, *http.Request, store.AuthSession)) authedHandler {
	return func(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
		if a.cfg.PlatformContent == nil {
			httprequest.WriteProblem(w, http.StatusServiceUnavailable, "content_unavailable", "The platform content library is not configured.")
			return
		}
		copy := *a
		copy.content = a.cfg.PlatformContent
		copy.platformScope = true
		handler(&copy, w, r, auth)
	}
}

func (a *API) platformContentRoutes() []RouteSpec {
	read := func(h func(*API, http.ResponseWriter, *http.Request, store.AuthSession)) http.HandlerFunc {
		return a.requireFullScope(a.platformContentRoute(h))
	}
	write := func(h func(*API, http.ResponseWriter, *http.Request, store.AuthSession)) http.HandlerFunc {
		return a.requireFullScope(a.withCSRF(a.platformContentRoute(h)))
	}
	return []RouteSpec{
		{"GET", "/api/v1/content/impact/{resource}", "platformGetContentImpact", read((*API).handleContentImpact)},
		{"GET", "/api/v1/content/post-revisions/{postPath}", "platformListPostRevisions", read((*API).handleListPostRevisions)},
		{"GET", "/api/v1/content/post-revisions/{postPath}/{revisionId}", "platformGetPostRevision", read((*API).handleGetPostRevision)},
		{"GET", "/api/v1/content/posts", "platformListPosts", read((*API).handleListPosts)},
		{"GET", "/api/v1/content/posts/taxonomy", "platformGetPostsTaxonomy", read((*API).handleGetPostsTaxonomy)},
		{"GET", "/api/v1/content/posts/vocabulary", "platformGetPostVocabulary", read((*API).handleGetPostVocabulary)},
		{"PUT", "/api/v1/content/posts/vocabulary", "platformPutPostVocabulary", write((*API).handlePutPostVocabulary)},
		{"POST", "/api/v1/content/posts/tags/rename", "platformRenamePostTag", write((*API).handleRenamePostTag)},
		{"GET", "/api/v1/content/posts/directories/{slug}", "platformGetPostDirectory", read((*API).handleGetPostDirectory)},
		{"PUT", "/api/v1/content/posts/directories/{slug}", "platformPutPostDirectory", write((*API).handlePutPostDirectory)},
		{"DELETE", "/api/v1/content/posts/directories/{slug}", "platformDeletePostCategory", write((*API).handleDeletePostCategory)},
		{"GET", "/api/v1/content/posts/media", "platformListPostMedia", read((*API).handleListPostMedia)},
		{"GET", "/api/v1/content/posts/media/file", "platformGetPostMedia", read((*API).handleGetPostMedia)},
		{"POST", "/api/v1/content/posts/media", "platformImportPostMedia", write((*API).handleImportPostMedia)},
		{"POST", "/api/v1/content/posts", "platformCreatePost", write((*API).handleCreatePost)},
		{"GET", "/api/v1/content/posts/{postPath}", "platformGetPost", read((*API).handleGetPost)},
		{"PUT", "/api/v1/content/posts/{postPath}", "platformPutPost", write((*API).handlePutPost)},
		{"DELETE", "/api/v1/content/posts/{postPath}", "platformDeletePost", write((*API).handleDeletePost)},
		{"GET", "/api/v1/content/friends", "platformGetFriends", read((*API).handleGetFriends)},
		{"PUT", "/api/v1/content/friends", "platformPutFriends", write((*API).handlePutFriends)},
		{"GET", "/api/v1/content/footprints", "platformGetFootprints", read((*API).handleGetFootprints)},
		{"PUT", "/api/v1/content/footprints", "platformPutFootprints", write((*API).handlePutFootprints)},
		{"GET", "/api/v1/content/albums", "platformGetAlbums", read((*API).handleGetAlbums)},
		{"POST", "/api/v1/content/albums/photos", "platformUploadAlbumPhoto", write((*API).handleUploadAlbumPhoto)},
		{"POST", "/api/v1/content/albums/process", "platformProcessAlbums", write((*API).handleEnqueueAlbumTask)},
		{"GET", "/api/v1/content/albums/tasks", "platformListMediaTasks", read((*API).handleListMediaTasks)},
		{"GET", "/api/v1/content/albums/thumbnail", "platformGetAlbumThumbnail", read((*API).handleGetAlbumThumbnail)},
		{"GET", "/api/v1/content/albums/{year}", "platformGetAlbumYear", read((*API).handleGetAlbumYear)},
		{"PUT", "/api/v1/content/albums/{year}", "platformPutAlbumYear", write((*API).handlePutAlbumYear)},
		{"DELETE", "/api/v1/content/albums/{year}/{filename}", "platformDeleteAlbumPhoto", write((*API).handleDeleteAlbumPhoto)},
		{"GET", "/api/v1/content/amap", "platformGetAMap", read((*API).handleGetPlatformAMap)},
		{"PUT", "/api/v1/content/amap", "platformPutAMap", write((*API).handlePutPlatformAMap)},
		{"GET", "/api/v1/content/ai", "platformGetAI", read((*API).handleGetPlatformAI)},
		{"PUT", "/api/v1/content/ai", "platformPutAI", write((*API).handlePutPlatformAI)},
		{"POST", "/api/v1/content/ai/test", "platformTestAI", write((*API).handleTestPlatformAI)},
		// The model call runs on the backend so the provider's key stays here.
		{"POST", "/api/v1/ai/describe-photo", "platformDescribePhoto", write((*API).handleDescribePhoto)},
		{"POST", "/api/v1/ai/draft-post", "platformDraftPost", write((*API).handleDraftPost)},
	}
}

// platformAI is the platform library's model configuration. The API key is
// write-only: only whether one is stored is reported.
type platformAI struct {
	Format    string `json:"format"`
	BaseURL   string `json:"baseUrl"`
	Model     string `json:"model"`
	APIKeySet bool   `json:"apiKeySet"`
	Digest    string `json:"digest"`
}

func writePlatformAI(w http.ResponseWriter, config content.SiteConfigDoc, digest string) {
	w.Header().Set("ETag", `"`+digest+`"`)
	httprequest.WriteJSON(w, http.StatusOK, platformAI{
		Format:    config.Services.AI.Format,
		BaseURL:   config.Services.AI.BaseURL,
		Model:     config.Services.AI.Model,
		APIKeySet: config.Services.AI.APIKey != "",
		Digest:    digest,
	})
}

// handleGetPlatformAI returns the platform library's model configuration.
func (a *API) handleGetPlatformAI(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	target, ok := a.contentTarget(w, r, auth, false)
	if !ok {
		return
	}
	config, _, digest, err := a.content.GetSiteConfig(target.ID)
	if err != nil {
		writeContentError(w, err, "Failed to read the model configuration.")
		return
	}
	writePlatformAI(w, config, digest)
}

// handlePutPlatformAI saves the model configuration under If-Match
// semantics. Omitting the API key keeps the stored value, an empty string
// clears it, and it is never returned.
func (a *API) handlePutPlatformAI(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	target, ok := a.contentTarget(w, r, auth, true)
	if !ok {
		return
	}
	var body struct {
		Format  string  `json:"format"`
		BaseURL string  `json:"baseUrl"`
		Model   string  `json:"model"`
		APIKey  *string `json:"apiKey"`
	}
	if !httprequest.DecodeJSON(w, r, &body, false) {
		return
	}
	expected, err := requireDigestIfMatch(w, r)
	if err != nil {
		return
	}
	saved, digest, err := a.content.SaveAIConfig(target.ID, body.Format, body.BaseURL, body.Model, body.APIKey, expected)
	if err != nil {
		writeContentError(w, err, "Failed to save the model configuration.")
		return
	}
	writePlatformAI(w, saved, digest)
}

func (a *API) handleTestPlatformAI(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	target, ok := a.contentTarget(w, r, auth, true)
	if !ok {
		return
	}
	doc, _, digest, err := a.content.GetSiteConfig(target.ID)
	if err != nil {
		writeContentError(w, err, "Failed to read the saved model configuration.")
		return
	}
	expected, err := requireDigestIfMatch(w, r)
	if err != nil {
		return
	}
	if expected != digest {
		writeContentError(w, content.ErrConflict, "Reload the saved model configuration before testing.")
		return
	}
	settings := doc.Services.AI
	if !aiproxy.ValidFormat(settings.Format) || settings.BaseURL == "" || settings.Model == "" {
		httprequest.WriteProblem(w, http.StatusUnprocessableEntity, "ai_unconfigured", "Configure and save a model before testing it.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	output, err := (aiproxy.Config{Format: aiproxy.Format(settings.Format), BaseURL: settings.BaseURL, Model: settings.Model, APIKey: settings.APIKey}).Complete(ctx, aiproxy.Request{Prompt: "Reply with OK.", MaxTokens: 32})
	var rejected *aiproxy.ErrRejected
	switch {
	case errors.As(err, &rejected):
		httprequest.WriteProblem(w, http.StatusBadGateway, "ai_rejected", rejected.Error())
	case err != nil:
		httprequest.WriteProblem(w, http.StatusBadGateway, "ai_unavailable", aiproxy.ErrUnavailable.Error())
	case strings.TrimSpace(output) == "":
		httprequest.WriteProblem(w, http.StatusBadGateway, "ai_unusable", "The model returned an empty response.")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// draftPostRequest asks the model for a summary and tag suggestions for an
// article body.
type draftPostRequest struct {
	Title    string `json:"title"`
	Body     string `json:"body"`
	Language string `json:"language,omitempty"`
}

// draftPostResult is the model's draft for an article.
type draftPostResult struct {
	Description string   `json:"description"`
	Tags        []string `json:"tags"`
}

// handleDraftPost sends an article's title and body to the configured model
// and returns a summary and tag suggestions as a draft; nothing is saved.
func (a *API) handleDraftPost(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	target, ok := a.contentTarget(w, r, auth, true)
	if !ok {
		return
	}
	var body draftPostRequest
	if !httprequest.DecodeJSON(w, r, &body, false) {
		return
	}
	language, ok := draftLanguage(w, body.Language, "the article's own language")
	if !ok {
		return
	}
	if strings.TrimSpace(body.Body) == "" {
		httprequest.WriteProblem(w, http.StatusBadRequest, "validation_error", "The article body is empty.")
		return
	}
	config, _, _, err := a.content.GetSiteConfig(target.ID)
	if err != nil || config.Services.AI.Model == "" || config.Services.AI.BaseURL == "" {
		httprequest.WriteProblem(w, http.StatusServiceUnavailable, "ai_unconfigured", "No model is configured for the platform. Set one in Platform settings.")
		return
	}
	// Bound the text sent: the opening of a long article is enough for a summary.
	article := []rune(body.Title + "\n\n" + body.Body)
	if len(article) > 24000 {
		article = article[:24000]
	}
	ctx, cancel := context.WithTimeout(r.Context(), 150*time.Second)
	defer cancel()
	text, err := aiproxy.Config{
		Format: aiproxy.Format(config.Services.AI.Format), BaseURL: config.Services.AI.BaseURL,
		Model: config.Services.AI.Model, APIKey: config.Services.AI.APIKey,
	}.Complete(ctx, aiproxy.Request{
		System:    "You write concise, factual metadata for a blog. Use only what the article says. Write all generated text in " + language + ".",
		Prompt:    fmt.Sprintf("Summarize this article in one or two sentences and suggest up to six tags. Return a JSON object with exactly two fields: \"description\" (a string) and \"tags\" (an array of short strings, lowercase where the language allows). Keep established proper names when appropriate.\n\nArticle:\n%s", string(article)),
		MaxTokens: 500,
		JSON:      true,
	})
	if err != nil {
		var rejected *aiproxy.ErrRejected
		switch {
		case errors.As(err, &rejected):
			httprequest.WriteProblem(w, http.StatusBadGateway, "ai_rejected", rejected.Error())
		case errors.Is(err, aiproxy.ErrUnavailable):
			httprequest.WriteProblem(w, http.StatusBadGateway, "ai_unavailable", err.Error())
		default:
			httprequest.WriteProblem(w, http.StatusBadRequest, "ai_failed", "The model did not return a usable answer.")
		}
		return
	}
	result, err := parseDraftPost(text)
	if err != nil {
		httprequest.WriteProblem(w, http.StatusBadGateway, "ai_unusable", "The model did not return a description and tags.")
		return
	}
	httprequest.WriteJSON(w, http.StatusOK, result)
}

// parseDraftPost accepts a JSON object, optionally fenced in markdown, and
// keeps at most six clean tags.
func parseDraftPost(text string) (draftPostResult, error) {
	text = strings.TrimSpace(text)
	if start := strings.Index(text, "{"); start >= 0 {
		if end := strings.LastIndex(text, "}"); end > start {
			text = text[start : end+1]
		}
	}
	var result draftPostResult
	if err := json.Unmarshal([]byte(text), &result); err != nil {
		return result, err
	}
	result.Description = strings.TrimSpace(result.Description)
	tags := result.Tags[:0]
	for _, tag := range result.Tags {
		tag = strings.TrimSpace(tag)
		if tag != "" && len(tags) < 6 {
			tags = append(tags, tag)
		}
	}
	result.Tags = tags
	if result.Description == "" && len(result.Tags) == 0 {
		return result, errors.New("empty draft")
	}
	return result, nil
}

// describePhotoRequest asks the model for a title, a description and an
// alt text for one stored photo.
type describePhotoRequest struct {
	Year     string `json:"year"`
	Filename string `json:"filename"`
	Language string `json:"language,omitempty"`
}

// describePhotoResult is the model's text for a photo, trimmed to the
// fields the console edits.
type describePhotoResult struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	Alt         string `json:"alt"`
}

// handleDescribePhoto sends a photo's thumbnail and camera facts to the
// configured model and returns its title, description and alt text as a
// draft; nothing is saved until the administrator applies it.
func (a *API) handleDescribePhoto(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	target, ok := a.contentTarget(w, r, auth, true)
	if !ok {
		return
	}
	var body describePhotoRequest
	if !httprequest.DecodeJSON(w, r, &body, false) {
		return
	}
	language, ok := draftLanguage(w, body.Language, "English")
	if !ok {
		return
	}
	config, _, _, err := a.content.GetSiteConfig(target.ID)
	if err != nil || config.Services.AI.Model == "" || config.Services.AI.BaseURL == "" {
		httprequest.WriteProblem(w, http.StatusServiceUnavailable, "ai_unconfigured", "No model is configured for the platform. Set one in Platform settings.")
		return
	}
	year, _, err := a.content.GetAlbumYear(target.ID, body.Year)
	if err != nil {
		writeContentError(w, err, "Failed to read the album.")
		return
	}
	var photo *content.AlbumPhoto
	for i := range year.Photos {
		if year.Photos[i].MatchesKey(body.Filename) {
			photo = &year.Photos[i]
			break
		}
	}
	if photo == nil {
		httprequest.WriteProblem(w, http.StatusNotFound, "not_found", "The photo is not in the album.")
		return
	}
	// The widest derivative under 960px is plenty for a caption and keeps the
	// request small; fall back to the smallest available.
	var variant *content.AlbumVariant
	for i := range photo.Variants {
		v := &photo.Variants[i]
		if v.Width <= 0 {
			continue
		}
		if variant == nil || (v.Width <= 960 && (variant.Width > 960 || v.Width > variant.Width)) || (v.Width > 960 && v.Width < variant.Width) {
			variant = v
		}
	}
	// Only the generated derivative leaves the store for this: the originals
	// stay behind the content boundary and the request stays small.
	if variant == nil {
		httprequest.WriteProblem(w, http.StatusNotFound, "not_found", "The photo has no processed image yet.")
		return
	}
	data, mediaType, err := a.content.ReadAlbumThumbnail(target.ID, variant.Path)
	if err != nil {
		writeContentError(w, err, "Failed to read the photo image.")
		return
	}
	image := &aiproxy.Image{Data: data, MediaType: mediaType}
	prompt := describePhotoPrompt(photo, language)
	ctx, cancel := context.WithTimeout(r.Context(), 150*time.Second)
	defer cancel()
	text, err := aiproxy.Config{
		Format:  aiproxy.Format(config.Services.AI.Format),
		BaseURL: config.Services.AI.BaseURL,
		Model:   config.Services.AI.Model,
		APIKey:  config.Services.AI.APIKey,
	}.Complete(ctx, aiproxy.Request{
		System:    "You write concise, factual metadata for a photo library. Describe only what is visible. Never guess names of people or places you cannot read. Write all generated text in " + language + ".",
		Prompt:    prompt,
		Images:    []aiproxy.Image{*image},
		MaxTokens: 600,
		JSON:      true,
	})
	if err != nil {
		var rejected *aiproxy.ErrRejected
		switch {
		case errors.As(err, &rejected):
			httprequest.WriteProblem(w, http.StatusBadGateway, "ai_rejected", rejected.Error())
		case errors.Is(err, aiproxy.ErrUnavailable):
			httprequest.WriteProblem(w, http.StatusBadGateway, "ai_unavailable", err.Error())
		default:
			httprequest.WriteProblem(w, http.StatusBadRequest, "ai_failed", "The model did not return a usable answer.")
		}
		return
	}
	result, err := parseDescription(text)
	if err != nil {
		httprequest.WriteProblem(w, http.StatusBadGateway, "ai_unusable", "The model did not return a title, description and alt text.")
		return
	}
	httprequest.WriteJSON(w, http.StatusOK, result)
}

// Keep the default used by older consoles that omitted the language field.
func draftLanguage(w http.ResponseWriter, value, fallback string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "":
		return fallback, true
	case "zh-cn", "zh", "zh-hans", "chinese", "simplified chinese", "简体中文", "中文":
		return "Simplified Chinese (zh-CN)", true
	case "en-us", "en", "english":
		return "English (en-US)", true
	}
	if len([]rune(value)) <= 40 && languageName.MatchString(value) {
		return value, true
	}
	httprequest.WriteProblem(w, http.StatusBadRequest, "validation_error", "Invalid output language.")
	return "", false
}

var languageName = regexp.MustCompile(`^[\p{L}]+(?:[ -][\p{L}]+)*$`)

// describePhotoPrompt names the task and the language, with the facts the
// camera recorded so the model does not contradict them.
func describePhotoPrompt(photo *content.AlbumPhoto, language string) string {
	var facts []string
	if photo.Make != "" || photo.Model != "" {
		facts = append(facts, "camera: "+strings.TrimSpace(photo.Make+" "+photo.Model))
	}
	if photo.LensModel != "" {
		facts = append(facts, "lens: "+photo.LensModel)
	}
	if photo.FocalLength != nil {
		facts = append(facts, fmt.Sprintf("focal length: %g mm", *photo.FocalLength))
	}
	if photo.FocalLengthIn35mm > 0 {
		facts = append(facts, fmt.Sprintf("35 mm equivalent: %d mm", photo.FocalLengthIn35mm))
	}
	if photo.Aperture != nil {
		facts = append(facts, fmt.Sprintf("aperture: f/%g", *photo.Aperture))
	}
	if photo.ExposureTime != nil {
		facts = append(facts, fmt.Sprintf("exposure: %g s", *photo.ExposureTime))
	}
	if photo.ExposureCompensation != nil {
		facts = append(facts, fmt.Sprintf("exposure compensation: %g EV", *photo.ExposureCompensation))
	}
	if photo.ISO > 0 {
		facts = append(facts, fmt.Sprintf("ISO: %d", photo.ISO))
	}
	if photo.Date != "" {
		facts = append(facts, "taken: "+photo.Date)
	}
	if photo.Width > 0 && photo.Height > 0 {
		facts = append(facts, fmt.Sprintf("pixels: %dx%d", photo.Width, photo.Height))
	}
	factText := "none"
	if len(facts) > 0 {
		factText = strings.Join(facts, "; ")
	}
	return fmt.Sprintf("Write metadata for this photo in %s. Return a JSON object with exactly three string fields: "+
		"\"title\" (at most 8 words), \"description\" (one or two sentences) and \"alt\" (a plain alt text under 125 characters). "+
		"Known facts: %s. Use the facts only as context; describe the picture.", language, factText)
}

// parseDescription accepts a JSON object, optionally fenced in markdown.
func parseDescription(text string) (describePhotoResult, error) {
	text = strings.TrimSpace(text)
	if start := strings.Index(text, "{"); start >= 0 {
		if end := strings.LastIndex(text, "}"); end > start {
			text = text[start : end+1]
		}
	}
	var result describePhotoResult
	if err := json.Unmarshal([]byte(text), &result); err != nil {
		return result, err
	}
	result.Title = strings.TrimSpace(result.Title)
	result.Description = strings.TrimSpace(result.Description)
	result.Alt = strings.TrimSpace(result.Alt)
	if result.Title == "" && result.Description == "" && result.Alt == "" {
		return result, errors.New("empty description")
	}
	return result, nil
}

// platformAMap is the platform library's AMap configuration. The security
// code is write-only: only whether one is stored is reported.
type platformAMap struct {
	BrowserKey      string `json:"browserKey"`
	ServiceHost     string `json:"serviceHost"`
	SecurityCodeSet bool   `json:"amapSecurityCodeSet"`
	Digest          string `json:"digest"`
}

func writePlatformAMap(w http.ResponseWriter, status int, config content.SiteConfigDoc, securitySet bool, digest string) {
	w.Header().Set("ETag", `"`+digest+`"`)
	httprequest.WriteJSON(w, status, platformAMap{
		BrowserKey:      config.Services.Amap.BrowserKey,
		ServiceHost:     config.Services.Amap.ServiceHost,
		SecurityCodeSet: securitySet,
		Digest:          digest,
	})
}

// handleGetPlatformAMap returns the platform library's AMap keys with the
// digest of the file that holds them.
func (a *API) handleGetPlatformAMap(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	target, ok := a.contentTarget(w, r, auth, false)
	if !ok {
		return
	}
	config, securitySet, digest, err := a.content.GetSiteConfig(target.ID)
	if err != nil {
		writeContentError(w, err, "Failed to read the platform map configuration.")
		return
	}
	writePlatformAMap(w, http.StatusOK, config, securitySet, digest)
}

// handlePutPlatformAMap saves the platform library's AMap keys under
// If-Match semantics. Omitting the security code keeps the stored value, an
// empty string clears it, and it is never returned.
func (a *API) handlePutPlatformAMap(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	target, ok := a.contentTarget(w, r, auth, true)
	if !ok {
		return
	}
	var body struct {
		BrowserKey   string  `json:"browserKey"`
		ServiceHost  string  `json:"serviceHost"`
		SecurityCode *string `json:"securityCode"`
	}
	if !httprequest.DecodeJSON(w, r, &body, false) {
		return
	}
	expected, err := requireDigestIfMatch(w, r)
	if err != nil {
		return
	}
	saved, digest, err := a.content.SaveAMapConfig(target.ID, body.BrowserKey, body.ServiceHost, body.SecurityCode, expected)
	if err != nil {
		writeContentError(w, err, "Failed to save the platform map configuration.")
		return
	}
	writePlatformAMap(w, http.StatusOK, saved, saved.Services.Amap.SecurityCode != "", digest)
}

func (a *API) enqueueContentMediaTask(r *http.Request, id, actor uuid.UUID) (store.MediaTask, error) {
	if err := a.requireAlbumWrite(r, id); err != nil {
		return store.MediaTask{}, err
	}
	if a.platformScope {
		return a.mediaTasks.CreatePlatform(r.Context(), id, actor, a.cfg.PlatformContentThemeID, "album-index")
	}
	return a.mediaTasks.Create(r.Context(), id, actor, "album-index")
}

func (a *API) requireAlbumWrite(r *http.Request, id uuid.UUID) error {
	if guard, ok := a.content.(interface {
		RequireContentWrite(context.Context, uuid.UUID, string) error
	}); ok {
		return guard.RequireContentWrite(r.Context(), id, "albums")
	}
	return nil
}

func contentCategory(path string) string {
	for _, category := range []string{"posts", "friends", "footprints", "albums"} {
		if strings.Contains(path, "/"+category+"/") || strings.HasSuffix(path, "/"+category) {
			return category
		}
	}
	return ""
}
