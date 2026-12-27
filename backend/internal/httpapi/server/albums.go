package server

import (
	"bytes"
	"errors"
	"github.com/google/uuid"
	"net/http"
	"time"
	"unicode/utf8"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

// handleGetAlbums returns the album index (years, totals, devices).
func (a *API) handleGetAlbums(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	target, ok := a.contentTarget(w, r, auth, false)
	if !ok {
		return
	}
	siteID := target.ID
	index, digest, err := a.content.GetAlbumIndex(siteID)
	if err != nil {
		writeContentError(w, err, "Failed to read the album index.")
		return
	}
	w.Header().Set("ETag", `"`+digest+`"`)
	httprequest.WriteJSON(w, http.StatusOK, map[string]any{"index": index, "digest": digest, "canEdit": target.CanEdit})
}

// handleGetAlbumYear returns one year's photos plus digest.
func (a *API) handleGetAlbumYear(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	target, ok := a.contentTarget(w, r, auth, false)
	if !ok {
		return
	}
	siteID := target.ID
	doc, digest, err := a.content.GetAlbumYear(siteID, r.PathValue("year"))
	if err != nil {
		writeContentError(w, err, "Failed to read the album year.")
		return
	}
	w.Header().Set("ETag", `"`+digest+`"`)
	httprequest.WriteJSON(w, http.StatusOK, map[string]any{"year": doc, "digest": digest, "canEdit": target.CanEdit})
}

func (a *API) handleGetAlbumThumbnail(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	// ASVS 8.2.2: thumbnails inherit album scope and membership permissions.
	target, ok := a.contentTarget(w, r, auth, false)
	if !ok {
		return
	}
	paths := r.URL.Query()["path"]
	if len(paths) != 1 {
		writeContentError(w, content.ErrInvalidPath, "")
		return
	}
	data, kind, err := a.content.ReadAlbumThumbnail(target.ID, paths[0])
	if err != nil {
		writeContentError(w, err, "Failed to read the album thumbnail.")
		return
	}
	// ASVS 3.2.1: serve only sniffed image types with a fixed safe policy.
	w.Header().Set("Content-Type", kind)
	w.Header().Set("Content-Disposition", "inline")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	w.Header().Set("Cache-Control", "private, no-store")
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
}

// yearEditBody is the editable projection of one year document: the
// year-level managed title/cover plus the per-photo managed fields in the
// authoritative submitted order.
type yearEditBody struct {
	Title  string `json:"title"`
	Cover  string `json:"cover"`
	Photos []struct {
		UUID        string  `json:"uuid"`
		Filename    string  `json:"filename"`
		Title       string  `json:"title"`
		Description string  `json:"description"`
		Alt         string  `json:"alt"`
		Publication *string `json:"publication"`
		Location    *string `json:"location"`
	} `json:"photos"`
}

// handlePutAlbumYear edits photo titles/descriptions/alt and the ordering.
// The submitted order is authoritative: entries are re-emitted in exactly
// the submitted sequence. Identity fields (path, variants) are
// importer-owned; the submitted filename set must be complete, unique, and
// identical to the stored set — no additions, removals (use delete/detach),
// or renames through this endpoint.
func (a *API) handlePutAlbumYear(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	rec, ok := a.contentTarget(w, r, auth, true)
	if !ok {
		return
	}
	var request struct {
		yearEditBody
		Year *yearEditBody `json:"year"`
	}
	if !httprequest.DecodeJSON(w, r, &request, false) {
		return
	}
	body := request.yearEditBody
	if request.Year != nil {
		if body.Photos != nil || body.Title != "" || body.Cover != "" {
			httprequest.WriteProblem(w, http.StatusBadRequest, "validation_error", "Submit one album year.")
			return
		}
		body = *request.Year
	}
	if body.Photos == nil {
		httprequest.WriteProblem(w, http.StatusBadRequest, "validation_error", "The complete photo list is required.")
		return
	}
	expected, err := requireDigestIfMatch(w, r)
	if err != nil {
		return
	}
	saved, digest, err := a.content.SaveAlbumYear(rec.ID, r.PathValue("year"), expected, func(doc *content.AlbumYear) error {
		if len(body.Photos) != len(doc.Photos) {
			return content.ErrConflict
		}
		// Year-level managed fields. The cover must name an existing photo
		// of this year (or be empty to fall back to the first thumbnail).
		if body.Cover != "" {
			found := false
			for _, photo := range doc.Photos {
				if photo.Filename == body.Cover {
					found = true
					break
				}
			}
			if !found {
				return &content.FieldError{Field: "cover", Message: "choose an existing photo of this year"}
			}
		}
		doc.Title = body.Title
		doc.Cover = body.Cover
		byUUID := make(map[string]content.AlbumPhoto, len(doc.Photos))
		byName := make(map[string]content.AlbumPhoto, len(doc.Photos))
		for _, photo := range doc.Photos {
			byUUID[photo.UUID] = photo
			byName[photo.Filename] = photo
		}
		next := make([]content.AlbumPhoto, 0, len(body.Photos))
		for _, edit := range body.Photos {
			photo, ok := byName[edit.Filename]
			if edit.UUID != "" {
				photo, ok = byUUID[edit.UUID]
				if edit.Filename != "" && edit.Filename != photo.Filename {
					ok = false
				}
			}
			if !ok {
				return &content.FieldError{Field: "photos", Message: "unknown, repeated or mismatched photo"}
			}
			delete(byUUID, photo.UUID)
			delete(byName, photo.Filename)
			photo.Title, photo.Description, photo.Alt = edit.Title, edit.Description, edit.Alt
			if edit.Publication != nil {
				switch *edit.Publication {
				case "hidden", "clean", "location", "precise":
					photo.Publication = *edit.Publication
				default:
					return &content.FieldError{Field: "publication", Message: "invalid publication choice"}
				}
			}
			if edit.Location != nil {
				if utf8.RuneCountInString(*edit.Location) > 160 {
					return &content.FieldError{Field: "location", Message: "location too long"}
				}
				photo.Location = *edit.Location
			}
			next = append(next, photo)
		}
		doc.Photos = next
		return nil
	})
	if err != nil {
		writeContentError(w, err, "Failed to save the album year.")
		return
	}
	w.Header().Set("ETag", `"`+digest+`"`)
	httprequest.WriteJSON(w, http.StatusOK, map[string]any{"year": saved, "digest": digest, "canEdit": rec.CanEdit})
}

// handleUploadAlbumPhoto accepts one original (multipart form field
// "file"), stores it under a server-controlled path, and queues the album
// indexing task whose status is queryable.
func (a *API) handleUploadAlbumPhoto(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	rec, ok := a.contentTarget(w, r, auth, true)
	if !ok {
		return
	}
	if a.mediaTasks == nil {
		httprequest.WriteProblem(w, http.StatusServiceUnavailable, "content_unavailable", "Album processing is not available on this server.")
		return
	}
	if err := a.requireAlbumWrite(r, rec.ID); err != nil {
		writeContentError(w, err, "The album content is read-only.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, content.MaxUploadBytes()+1<<20)
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		httprequest.WriteProblem(w, http.StatusBadRequest, "validation_error", "The upload must be a multipart form with one file field.")
		return
	}
	if len(r.MultipartForm.File) != 1 || len(r.MultipartForm.File["file"]) != 1 || len(r.MultipartForm.Value["uploadId"]) > 1 {
		httprequest.WriteProblem(w, 400, "validation_error", "Expected one file and at most one upload ID.")
		return
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		httprequest.WriteProblem(w, http.StatusBadRequest, "validation_error", "The upload must contain a file field named file.")
		return
	}
	defer file.Close()
	if values := r.MultipartForm.Value["uploadId"]; len(values) == 1 {
		key, err := uuid.Parse(values[0])
		if err != nil || key == uuid.Nil || key.String() != values[0] {
			httprequest.WriteProblem(w, 400, "validation_error", "Invalid upload ID.")
			return
		}
		receipt, err := a.content.UploadOnce(rec.ID, auth.User.ID, key, file, func() (uuid.UUID, error) {
			task, err := a.enqueueContentMediaTask(r, rec.ID, auth.User.ID)
			return task.ID, err
		})
		if errors.Is(err, store.ErrOperatorForbidden) {
			httprequest.WriteProblem(w, 403, "forbidden", "Cannot queue album processing.")
			return
		}
		if errors.Is(err, content.ErrTooLarge) {
			httprequest.WriteProblem(w, 413, "request_too_large", "The upload exceeds the size limit.")
			return
		}
		if err != nil {
			writeContentError(w, err, "Check the upload receipt before retrying.")
			return
		}
		httprequest.WriteJSON(w, http.StatusAccepted, receipt)
		return
	}
	rel, err := a.content.StoreUpload(rec.ID, file, 0)
	if err != nil {
		if errors.Is(err, content.ErrTooLarge) {
			httprequest.WriteProblem(w, http.StatusRequestEntityTooLarge, "request_too_large", "The upload exceeds the size limit.")
			return
		}
		writeContentError(w, err, "Failed to store the upload.")
		return
	}
	task, err := a.enqueueContentMediaTask(r, rec.ID, auth.User.ID)
	if errors.Is(err, store.ErrOperatorForbidden) {
		httprequest.WriteProblem(w, http.StatusForbidden, "forbidden", "The upload was stored, but the account no longer has permission to queue processing.")
		return
	}
	if err != nil {
		a.logger.Error("enqueue media task", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "The upload was stored but processing could not be queued.")
		return
	}
	httprequest.WriteJSON(w, http.StatusAccepted, map[string]any{"path": rel, "taskId": task.ID})
}

// handleEnqueueAlbumTask re-queues the album indexing task (retry).
func (a *API) handleEnqueueAlbumTask(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	rec, ok := a.contentTarget(w, r, auth, true)
	if !ok {
		return
	}
	var body struct{}
	if !httprequest.DecodeJSON(w, r, &body, true) {
		return
	}
	if a.mediaTasks == nil {
		httprequest.WriteProblem(w, http.StatusServiceUnavailable, "content_unavailable", "Album processing is not available on this server.")
		return
	}
	task, err := a.enqueueContentMediaTask(r, rec.ID, auth.User.ID)
	if errors.Is(err, store.ErrOperatorForbidden) {
		httprequest.WriteProblem(w, http.StatusForbidden, "forbidden", "The current account cannot queue album processing.")
		return
	}
	if err != nil {
		a.logger.Error("enqueue media task", "error", err)
		writeContentError(w, err, "Failed to queue the task.")
		return
	}
	httprequest.WriteJSON(w, http.StatusAccepted, map[string]any{"taskId": task.ID})
}

// handleListMediaTasks returns the site's recent media tasks.
func (a *API) handleListMediaTasks(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	target, ok := a.contentTarget(w, r, auth, false)
	if !ok {
		return
	}
	response := map[string]any{"canEdit": target.CanEdit}
	var include []uuid.UUID
	if values, ok := r.URL.Query()["uploadId"]; ok {
		if len(values) != 1 {
			httprequest.WriteProblem(w, 400, "validation_error", "Expected one upload ID.")
			return
		}
		key, err := uuid.Parse(values[0])
		if err != nil || key == uuid.Nil || key.String() != values[0] {
			httprequest.WriteProblem(w, 400, "validation_error", "Invalid upload ID.")
			return
		}
		if !target.CanEdit {
			httprequest.WriteProblem(w, 403, "forbidden", "Album editing required.")
			return
		}
		receipt, err := a.content.AlbumReceipt(target.ID, auth.User.ID, key)
		if err == nil {
			response["receipt"] = receipt
			if task, err := uuid.Parse(receipt.TaskID); err == nil {
				include = append(include, task)
			}
		} else if !errors.Is(err, content.ErrNotFound) {
			writeContentError(w, err, "Failed to read upload receipt.")
			return
		}
	}
	tasks, err := a.store.MediaTasks.ListForContentScope(r.Context(), target.ID, auth.User.ID, include...)
	if err != nil {
		writeSiteLookupError(w, err)
		return
	}
	out := make([]map[string]any, 0, len(tasks))
	for _, task := range tasks {
		entry := map[string]any{
			"id": task.ID.String(), "kind": task.Kind, "status": task.Status,
			"createdAt": task.CreatedAt.UTC().Format(time.RFC3339Nano),
		}
		if task.Failure != nil {
			entry["failure"] = task.Failure
		}
		if task.FinishedAt != nil {
			entry["finishedAt"] = task.FinishedAt.UTC().Format(time.RFC3339Nano)
		}
		out = append(out, entry)
	}
	response["tasks"] = out
	httprequest.WriteJSON(w, http.StatusOK, response)
}

// handleDeleteAlbumPhoto removes a photo. The default (hard) mode deletes
// the original, thumbnails, and metadata entry, but only after proving that
// no live or rollback-able release still references the photo; a failed or
// unreadable reference scan refuses the deletion. The `mode=detach` form
// removes the photo from the next build's metadata only, keeping files for
// releases that still reference them.
func (a *API) handleDeleteAlbumPhoto(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	rec, ok := a.contentTarget(w, r, auth, true)
	if !ok {
		return
	}
	expected, err := requireDigestIfMatch(w, r)
	if err != nil {
		return
	}
	if r.URL.Query().Get("mode") == "detach" {
		if err := a.content.DetachAlbumPhoto(rec.ID, r.PathValue("year"), r.PathValue("filename"), expected); err != nil {
			writeContentError(w, err, "Failed to detach the photo.")
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	releaseJSONs, err := content.ReleaseMetadataForScope(a.releasesRoot, rec.ID, a.platformScope)
	if err != nil {
		a.logger.Error("scan release references for photo deletion", "siteId", rec.ID, "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "reference_scan_failed", "The release reference scan failed; deletion is refused until the references can be verified.")
		return
	}
	err = a.content.DeleteAlbumPhoto(rec.ID, r.PathValue("year"), r.PathValue("filename"), releaseJSONs, expected)
	if err != nil {
		var inUse *content.PhotoInUseError
		if errors.As(err, &inUse) {
			httprequest.WriteProblem(w, http.StatusConflict, "photo_in_use", "This photo is still referenced by a live or rollback-able release; detach it from future builds now and hard-delete after those releases are retired.")
			return
		}
		writeContentError(w, err, "Failed to delete the photo.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleGetFootprints returns the footprints document plus digest.
func (a *API) handleGetFootprints(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	target, ok := a.contentTarget(w, r, auth, false)
	if !ok {
		return
	}
	siteID := target.ID
	doc, digest, err := a.content.GetFootprints(siteID)
	if err != nil {
		writeContentError(w, err, "Failed to read footprints.")
		return
	}
	w.Header().Set("ETag", `"`+digest+`"`)
	httprequest.WriteJSON(w, http.StatusOK, map[string]any{"footprints": doc, "digest": digest, "canEdit": target.CanEdit})
}

// handlePutFootprints replaces the footprints document under If-Match
// semantics with full schema validation.
func (a *API) handlePutFootprints(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	rec, ok := a.contentTarget(w, r, auth, true)
	if !ok {
		return
	}
	var body struct {
		Footprints content.FootprintsDoc `json:"footprints"`
	}
	if !httprequest.DecodeJSON(w, r, &body, false) {
		return
	}
	expected, err := requireDigestIfMatch(w, r)
	if err != nil {
		return
	}
	saved, digest, err := a.content.SaveFootprints(rec.ID, body.Footprints, expected)
	if err != nil {
		writeContentError(w, err, "Failed to save footprints.")
		return
	}
	w.Header().Set("ETag", `"`+digest+`"`)
	httprequest.WriteJSON(w, http.StatusOK, map[string]any{"footprints": saved, "digest": digest, "canEdit": rec.CanEdit})
}
