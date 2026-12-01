package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/publicationmedia"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/staticpackage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

func (a *API) handleStaticPackage(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	site, ok := parseSiteID(w, r)
	if !ok {
		return
	}
	rec, err := a.store.Sites.GetForUser(r.Context(), site, auth.User.ID)
	if err != nil {
		writeSiteLookupError(w, err)
		return
	}
	if a.cfg.BuildsRoot == "" || !a.managedDelivery(r.Context(), rec, auth).StaticPackageEnabled {
		httprequest.WriteProblem(w, 409, "static_package_unavailable", "This website does not allow static package uploads.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, staticpackage.MaxUpload+(1<<20))
	if err = r.ParseMultipartForm(1 << 20); err != nil {
		var oversized *http.MaxBytesError
		if errors.As(err, &oversized) {
			httprequest.WriteProblem(w, 413, "request_too_large", "The package exceeds the upload limit.")
			return
		}
		httprequest.WriteProblem(w, 400, "validation_error", "Upload one ZIP file in the file field.")
		return
	}
	defer r.MultipartForm.RemoveAll()
	fallback := false
	if values, provided := r.MultipartForm.Value["spaFallback"]; provided {
		if len(values) != 1 || (values[0] != "true" && values[0] != "false") {
			httprequest.WriteProblem(w, 422, "validation_error", "spaFallback must be true or false.")
			return
		}
		fallback = values[0] == "true"
		delete(r.MultipartForm.Value, "spaFallback")
	}
	if len(r.MultipartForm.File) != 1 || len(r.MultipartForm.File["file"]) != 1 || len(r.MultipartForm.Value) != 0 {
		httprequest.WriteProblem(w, 400, "validation_error", "Upload exactly one ZIP file.")
		return
	}
	item := r.MultipartForm.File["file"][0]
	if item.Size > staticpackage.MaxUpload {
		httprequest.WriteProblem(w, 413, "request_too_large", "The package exceeds the upload limit.")
		return
	}
	in, err := item.Open()
	if err != nil {
		a.adminError(w, r, err)
		return
	}
	defer in.Close()
	id := uuid.New()
	stage, err := staticpackage.BeginUpload(a.cfg.BuildsRoot, id)
	if err != nil {
		a.adminError(w, r, err)
		return
	}
	defer stage.Close()
	keep := false
	reconcileLater := false
	defer func() {
		if !reconcileLater {
			if err := stage.Finish(keep); err != nil {
				a.logger.Error("clean static upload staging", "buildId", id, "error", err)
			}
		}
	}()
	artifacts := filepath.Join(stage.Dir, "artifacts")
	if err = os.Mkdir(artifacts, 0700); err != nil {
		a.adminError(w, r, err)
		return
	}
	identity, err := staticpackage.Extract(r.Context(), in, item.Size, artifacts)
	if err != nil {
		if errors.Is(err, staticpackage.ErrInvalid) {
			httprequest.WriteProblem(w, 422, "invalid_static_package", "Select a static website ZIP containing an index.html and ordinary files.")
			return
		}
		a.adminError(w, r, err)
		return
	}
	if err = publicationmedia.FreezeTree(artifacts); err != nil {
		a.adminError(w, r, err)
		return
	}
	build, err := a.store.Builds.RecordStaticPackage(r.Context(), site, auth.User.ID, id, artifacts, identity, fallback)
	if err != nil {
		// Commit may already have reached PostgreSQL even after disconnection.
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		var check error
		keep, check = a.store.Builds.StaticPackageCommitted(ctx, id)
		reconcileLater = check != nil
		a.adminError(w, r, err)
		return
	}
	keep = true
	w.Header().Set("Location", "/api/v1/sites/"+site.String()+"/builds/"+id.String())
	setAuditResource(r, id)
	httprequest.WriteJSON(w, 201, toBuildDTO(build))
}

func (a *API) handleDeploySelectedTheme(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	site, ok := parseSiteID(w, r)
	if !ok {
		return
	}
	rec, err := a.store.Sites.GetForUser(r.Context(), site, auth.User.ID)
	if err != nil {
		writeSiteLookupError(w, err)
		return
	}
	if !a.siteDTO(r, rec, auth).Workspace.Deployable || a.publisher == nil || a.buildEnqueuer == nil {
		httprequest.WriteProblem(w, 409, "deployment_unavailable", "This website is not ready for deployment.")
		return
	}
	var body struct {
		RequestID              uuid.UUID       `json:"requestId"`
		ThemeID                string          `json:"themeId"`
		ThemeVersion           string          `json:"themeVersion"`
		ThemeSelectionRevision int64           `json:"themeSelectionRevision"`
		ContentSourcesRevision *int64          `json:"contentSourcesRevision"`
		ContentTarget          json.RawMessage `json:"contentTarget"`
	}
	if !httprequest.DecodeJSON(w, r, &body, false) {
		return
	}
	if _, err := model.ParseContentTarget(body.ContentTarget); err != nil || body.RequestID == uuid.Nil || body.ThemeID == "" || body.ThemeVersion == "" || body.ThemeSelectionRevision < 1 || (body.ContentSourcesRevision != nil && *body.ContentSourcesRevision < 0) {
		httprequest.WriteProblem(w, 422, "validation_error", "Invalid deployment request or content target.")
		return
	}
	if len(body.ContentTarget) > 0 && !a.cfg.ContentTargetsEnabled {
		httprequest.WriteProblem(w, 409, "content_target_unavailable", "This server cannot build a specific saved content revision.")
		return
	}
	b, err := a.store.Builds.CreateRequested(r.Context(), site, auth.User.ID, store.BuildRequest{RequestID: body.RequestID, ThemeID: body.ThemeID, ThemeVersion: body.ThemeVersion, SelectionRevision: &body.ThemeSelectionRevision, ContentSourcesRevision: body.ContentSourcesRevision, ContentTarget: body.ContentTarget, Deploy: true})
	if errors.Is(err, store.ErrPreconditionFailed) || errors.Is(err, store.ErrNoThemeSelection) {
		httprequest.WriteProblem(w, 412, "precondition_failed", "The theme selection or content sources changed.")
		return
	}
	if err != nil {
		a.adminError(w, r, err)
		return
	}
	if b.Status == model.BuildStatusQueued {
		a.buildEnqueuer.Enqueue(b.ID)
	}
	w.Header().Set("Location", "/api/v1/sites/"+site.String()+"/builds/"+b.ID.String())
	setAuditResource(r, b.ID)
	httprequest.WriteJSON(w, 202, toBuildDTO(b))
}

func (a *API) handleRestoreOriginalWebsite(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	id, ok := parseSiteID(w, r)
	if !ok {
		return
	}
	rec, err := a.store.Sites.GetForUser(r.Context(), id, auth.User.ID)
	if err != nil {
		writeSiteLookupError(w, err)
		return
	}
	if !a.managedDelivery(r.Context(), rec, auth).OriginalSiteRestorable {
		httprequest.WriteProblem(w, 409, "original_site_unavailable", "The original site directory is not available for restore.")
		return
	}
	var body struct {
		Expected uuid.UUID `json:"expectedReleaseId"`
	}
	if !httprequest.DecodeJSON(w, r, &body, false) {
		return
	}
	if body.Expected == uuid.Nil {
		httprequest.WriteProblem(w, 422, "validation_error", "The current release ID is required.")
		return
	}
	publisher, ok := a.publisher.(interface {
		RestoreOriginal(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error
	})
	if !ok {
		httprequest.WriteProblem(w, 503, "publish_unavailable", "The publication manager is unavailable.")
		return
	}
	if err = publisher.RestoreOriginal(r.Context(), id, body.Expected, auth.User.ID); err != nil {
		if errors.Is(err, store.ErrConflict) || errors.Is(err, caddymanage.ErrConflict) || errors.Is(err, caddymanage.ErrUnsupported) {
			httprequest.WriteProblem(w, 409, "original_site_unavailable", "The release or original site changed. Refresh before restoring.")
			return
		}
		a.caddyError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
