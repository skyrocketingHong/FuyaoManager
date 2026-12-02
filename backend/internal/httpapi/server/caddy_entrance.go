package server

import (
	"context"
	"github.com/google/uuid"
	"net/http"
	"strings"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

func (a *API) entranceAvailable(w http.ResponseWriter) bool {
	if !a.cfg.CaddyManagementEnabled || a.cfg.CaddyControl == nil {
		httprequest.WriteProblem(w, 503, "caddy_deployment_disabled", "The managed Caddy entrance capability is not enabled.")
		return false
	}
	return true
}

func (a *API) handleEntrancePolicy(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	if !a.entranceAvailable(w) {
		return
	}
	result, err := a.cfg.CaddyControl(r.Context(), caddymanage.Request{Operation: "entrance-options", SiteKey: "entrances"})
	if err != nil {
		a.caddyError(w, r, err)
		return
	}
	if result.EntranceOptions == nil {
		a.caddyError(w, r, caddymanage.ErrUnavailable)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httprequest.WriteJSON(w, 200, result.EntranceOptions)
}

func (a *API) handleAttachEntrance(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	id, ok := parseSiteID(w, r)
	if !ok || !a.entranceAvailable(w) {
		return
	}
	var body struct {
		Kind string `json:"kind"`
	}
	if !httprequest.DecodeJSON(w, r, &body, false) {
		return
	}
	if caddymanage.ManagedSiteKey(body.Kind, id.String()) == "" {
		a.caddyError(w, r, caddymanage.ErrInvalidRequest)
		return
	}
	a.attachEntrance(w, r, auth, id, body.Kind)
}
func (a *API) attachEntrance(w http.ResponseWriter, r *http.Request, auth store.AuthSession, id uuid.UUID, kind string) {
	err := a.adoptEntrance(r.Context(), auth.User.ID, id, kind, r.Header.Get("If-Match"))
	if err != nil {
		a.caddyError(w, r, err)
		return
	}
	if kind == "static" && a.provisioner != nil {
		if !a.provisionAdoptedSite(w, r, auth, id) {
			return
		}
	}
	a.writeCaddyState(w, r, auth, id)
}

func (a *API) adoptEntrance(ctx context.Context, actor, id uuid.UUID, kind, match string) error {
	return a.store.AttachCaddyEntrance(ctx, actor, id, kind, func(key, existing string) (caddymanage.Result, error) {
		digest := caddymanage.Digest(nil)
		if existing != "" {

			prefix := "\"entrance-" + id.String() + "-"
			if !strings.HasPrefix(match, prefix) || !strings.HasSuffix(match, "\"") {
				return caddymanage.Result{}, store.ErrPreconditionFailed
			}
			expected := strings.TrimSuffix(strings.TrimPrefix(match, prefix), "\"")
			result, err := a.cfg.CaddyControl(ctx, caddymanage.Request{Operation: "entrance-adopt", SiteKey: existing, SiteID: id.String(), ExpectedDigest: expected})
			if err != nil {
				return caddymanage.Result{}, err
			}
			digest = result.SourceDigest
		}
		return a.cfg.CaddyControl(ctx, caddymanage.Request{Operation: "adopt", SiteKey: key, ExpectedDigest: digest})
	})
}
