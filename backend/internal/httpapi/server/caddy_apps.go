package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

const caddyAppsAPI = "/api/v1/admin/caddy/apps"

func (a *API) handleCaddyApps(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	read := r.Method == http.MethodGet || r.Method == http.MethodHead
	empty := func() { httprequest.WriteJSON(w, 200, caddymanage.AppDocument{Sections: []caddymanage.AppSection{}}) }
	if !a.cfg.CaddyManagementEnabled || a.cfg.CaddyControl == nil {
		if read {
			empty()
		} else {
			a.entranceAvailable(w)
		}
		return
	}
	req := caddymanage.Request{Operation: "apps-read"}
	if !read {
		tag := r.Header.Get("If-Match")
		if tag == "" {
			httprequest.WriteProblem(w, 428, "precondition_required", "Read the current Caddy revision first.")
			return
		}
		if len(r.Header.Values("If-Match")) != 1 || !strings.HasPrefix(tag, "\"apps-") || !strings.HasSuffix(tag, "\"") || len(tag) != 71 {
			httprequest.WriteProblem(w, 412, "precondition_failed", "Use the exact Caddy revision.")
			return
		}
		req.ExpectedDigest = tag[6 : len(tag)-1]
		req.Operation = "apps-validate"
		if r.Method == http.MethodPut {
			req.Operation = "apps-apply"
		}
		var change caddymanage.AppChange
		if !httprequest.DecodeJSON(w, r, &change, false) {
			return
		}
		req.App = &change
		raw, _ := json.Marshal(req)
		if _, err := caddymanage.DecodeRequest(bytes.NewReader(raw)); err != nil {
			httprequest.WriteProblem(w, 400, "validation_error", "Invalid application configuration or preview.")
			return
		}
		if audit := store.AuditRequestFrom(r.Context()); audit != nil {
			audit.Event.ResourceID = "caddy-apps"
		}
	}

	run := func(ctx context.Context) error {
		result, err := a.cfg.CaddyControl(ctx, req)
		switch {
		case read && errors.Is(err, caddymanage.ErrNotRegistered):
			empty()
		case !read && errors.Is(err, caddymanage.ErrConflict):
			httprequest.WriteProblem(w, 412, "precondition_failed", "The configuration or preview changed. Read the active configuration again.")
		case err != nil:
			a.caddyError(w, r, err)
		case result.Apps == nil || len(result.SourceDigest) != 64:
			a.caddyError(w, r, caddymanage.ErrUnavailable)
		default:
			w.Header().Set("ETag", strconv.Quote("apps-"+result.SourceDigest))
			httprequest.WriteJSON(w, 200, result.Apps)
		}
		return nil
	}
	if read {
		_ = run(r.Context())
		return
	}
	if err := a.store.WithActiveAdminSession(r.Context(), auth, run); err != nil {
		a.adminError(w, r, err)
	}
}
