package server

import (
	"net/http"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

// Only the site owner may inspect disabled channels or redirect contributions.
func (a *API) paymentSite(w http.ResponseWriter, r *http.Request, auth store.AuthSession) (uuid.UUID, bool) {
	id, ok := parseSiteID(w, r)
	if !ok {
		return uuid.Nil, false
	}
	rec, err := a.store.Sites.GetForUser(r.Context(), id, auth.User.ID)
	if err != nil {
		writeSiteLookupError(w, err)
		return uuid.Nil, false
	}
	if rec.Role != model.RoleOwner {
		httprequest.WriteProblem(w, http.StatusForbidden, "forbidden", "Only the site owner can manage contribution channels.")
		return uuid.Nil, false
	}
	w.Header().Set("Cache-Control", "no-store")
	return id, true
}

func (a *API) handleGetPayments(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	id, ok := a.paymentSite(w, r, auth)
	if !ok {
		return
	}
	rows, digest, err := a.content.GetPayments(id)
	writePayments(w, rows, digest, err)
}

func (a *API) handlePutPayments(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	id, ok := a.paymentSite(w, r, auth)
	if !ok {
		return
	}
	expected, err := requireDigestIfMatch(w, r)
	if err != nil {
		return
	}
	var body struct {
		Payments []content.Payment `json:"payments"`
	}
	if !httprequest.DecodeJSON(w, r, &body, false) {
		return
	}
	rows, digest, err := a.content.SavePayments(id, body.Payments, expected)
	writePayments(w, rows, digest, err)
}

func writePayments(w http.ResponseWriter, rows []content.Payment, digest string, err error) {
	if err != nil {
		writeContentError(w, err, "Failed to process contribution channels.")
		return
	}
	w.Header().Set("ETag", `"`+digest+`"`)
	httprequest.WriteJSON(w, http.StatusOK, map[string]any{"payments": rows, "digest": digest})
}
