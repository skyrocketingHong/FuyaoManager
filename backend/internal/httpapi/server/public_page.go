package server

import (
	"context"
	"errors"
	"net/http"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/publicpage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

func writePublicPageAppearance(w http.ResponseWriter, appearance publicpage.Appearance, digest string) {
	w.Header().Set("ETag", `"`+digest+`"`)
	httprequest.WriteJSON(w, http.StatusOK, appearance)
}

func (a *API) handleGetAdminPublicPage(w http.ResponseWriter, r *http.Request, _ store.AuthSession) {
	appearance, digest, err := a.cfg.PublicPage.Read()
	if err != nil {
		a.publicPageError(w, r, err)
		return
	}
	writePublicPageAppearance(w, appearance, digest)
}

func (a *API) handlePutAdminPublicPage(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	if a.cfg.PublicPage == nil {
		a.publicPageError(w, r, publicpage.ErrUnavailable)
		return
	}
	var appearance publicpage.Appearance
	if !httprequest.DecodeJSON(w, r, &appearance, false) {
		return
	}
	expected, err := requireDigestIfMatch(w, r)
	if err != nil {
		return
	}
	var digest string
	if err := a.store.WithActiveAdminSession(r.Context(), auth, func(ctx context.Context) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		var err error
		digest, err = a.cfg.PublicPage.Save(appearance, expected)
		return err
	}); err != nil {
		a.publicPageError(w, r, err)
		return
	}
	writePublicPageAppearance(w, appearance, digest)
}

func (a *API) publicPageError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, publicpage.ErrUnavailable):
		if err != publicpage.ErrUnavailable {
			a.logger.Error("public page publication unavailable", "error", err)
		}
		httprequest.WriteProblem(w, http.StatusServiceUnavailable, "public_page_unavailable", "The public page publication directory is unavailable.")
	case errors.Is(err, publicpage.ErrInvalid):
		httprequest.WriteProblem(w, http.StatusBadRequest, "validation_error", "Choose a supported color scheme and background.")
	case errors.Is(err, publicpage.ErrStale):
		httprequest.WriteProblem(w, http.StatusPreconditionFailed, "precondition_failed", "The public page appearance changed. Reload the settings before saving.")
	default:
		a.adminError(w, r, err)
	}
}
