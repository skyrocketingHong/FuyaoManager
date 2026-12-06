package server

import (
	"context"
	"errors"
	"io/fs"
	"net/http"
	"strconv"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/radar"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

const radarAPI = "/api/v1/admin/services/apple-watch-challenge-radar"

func (a *API) handleRadarStatus(w http.ResponseWriter, r *http.Request, _ store.AuthSession) {
	if a.cfg.RadarControl == nil {
		httprequest.WriteJSON(w, 200, radar.Status{State: "unavailable", Deployment: "idle"})
		return
	}
	a.radarStatus(w, r.Context(), radar.Request{Op: "status"}, 200)
}

func (a *API) handleRadarLogs(w http.ResponseWriter, r *http.Request, _ store.AuthSession) {
	source := r.URL.Query().Get("source")
	if source == "" {
		source = "runtime"
	}
	tail := 200
	if raw := r.URL.Query().Get("tail"); raw != "" {
		var err error
		tail, err = strconv.Atoi(raw)
		if err != nil || tail < 1 || tail > 500 {
			httprequest.WriteProblem(w, 400, "validation_error", "Tail must be between 1 and 500 lines.")
			return
		}
	}
	if source != "runtime" && source != "deployment" {
		httprequest.WriteProblem(w, 400, "validation_error", "Unknown Radar log source.")
		return
	}
	if a.cfg.RadarControl == nil {
		writeRadarError(w, nil)
		return
	}
	result, err := a.cfg.RadarControl(r.Context(), radar.Request{Op: "logs", Source: source, Tail: tail})
	if err != nil || result.Logs == nil {
		writeRadarError(w, err)
		return
	}
	httprequest.WriteJSON(w, 200, result.Logs)
}

func (a *API) handleRadarFiles(w http.ResponseWriter, r *http.Request, _ store.AuthSession) {
	if a.cfg.RadarFilesDir == "" {
		writeRadarError(w, nil)
		return
	}
	files, err := radar.ReadFiles(a.cfg.RadarFilesDir, r.URL.Query().Get("path"))
	switch {
	case errors.Is(err, fs.ErrNotExist):
		httprequest.WriteProblem(w, 404, "radar_file_not_found", "The published calendar file does not exist.")
	case errors.Is(err, radar.ErrTooLarge):
		httprequest.WriteProblem(w, 413, "radar_file_too_large", "The published calendar exceeds the preview limit.")
	case err != nil:
		writeRadarError(w, err)
	default:
		httprequest.WriteJSON(w, 200, files)
	}
}

func (a *API) handleRadarAction(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	var body struct {
		Action string `json:"action"`
	}
	if !httprequest.DecodeJSON(w, r, &body, false) {
		return
	}
	if !radar.ValidAction(body.Action) {
		httprequest.WriteProblem(w, 400, "validation_error", "Unknown Radar operation.")
		return
	}
	if a.cfg.RadarControl == nil {
		writeRadarError(w, nil)
		return
	}
	if audit := store.AuditRequestFrom(r.Context()); audit != nil {
		audit.Event.ResourceID = "apple-watch-challenge-radar"
		audit.Event.Details.After = &body.Action
	}
	// ASVS 8.3.1: repeat the active administrator and full session checks at admission.
	err := a.store.WithActiveAdminSession(r.Context(), auth, func(ctx context.Context) error {
		a.radarStatus(w, ctx, radar.Request{Op: "action", Action: body.Action}, http.StatusAccepted)
		return nil
	})
	if err != nil {
		a.adminError(w, r, err)
	}
}

func (a *API) radarStatus(w http.ResponseWriter, ctx context.Context, request radar.Request, code int) {
	result, err := a.cfg.RadarControl(ctx, request)
	if err != nil || result.Status == nil {
		writeRadarError(w, err)
		return
	}
	httprequest.WriteJSON(w, code, result.Status)
}

func writeRadarError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, radar.ErrBusy):
		httprequest.WriteProblem(w, 409, "radar_operation_busy", "A Radar operation is already in progress.")
	case errors.Is(err, radar.ErrRejected):
		httprequest.WriteProblem(w, 409, "radar_operation_rejected", "The current deployment state does not permit this action.")
	default:
		httprequest.WriteProblem(w, 503, "radar_unavailable", "The Radar service control is unavailable. Refresh the status before retrying an action.")
	}
}
