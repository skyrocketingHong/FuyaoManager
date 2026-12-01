package server

import (
	"errors"
	"net/http"

	"github.com/google/uuid"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/publicpage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

type legacyPublicPageAppearance struct {
	ColorScheme string `json:"colorScheme"`
	Background  string `json:"background"`
}

func writePublicPage(w http.ResponseWriter, appearance publicpage.Appearance, digest string, legacy bool) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("ETag", `"`+digest+`"`)
	if legacy {
		httprequest.WriteJSON(w, http.StatusOK, legacyPublicPageAppearance{ColorScheme: appearance.ColorScheme, Background: appearance.Background})
		return
	}
	httprequest.WriteJSON(w, http.StatusOK, appearance)
}

func (a *API) handleGetAdminPublicPage(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	a.getPublicPage(w, r, auth, nil)
}

func (a *API) handleGetSitePublicPage(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	if siteID, ok := parseSiteID(w, r); ok {
		a.getPublicPage(w, r, auth, &siteID)
	}
}

func (a *API) getPublicPage(w http.ResponseWriter, r *http.Request, auth store.AuthSession, siteID *uuid.UUID) {
	if err := a.store.CheckPublicPageOwner(r.Context(), siteID, auth.User.ID); err != nil {
		a.publicPageError(w, r, err)
		return
	}
	appearance, digest, err := a.cfg.PublicPage.Read()
	if err != nil {
		a.publicPageError(w, r, err)
		return
	}
	writePublicPage(w, appearance, digest, siteID == nil)
}

func (a *API) handlePutAdminPublicPage(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	a.putPublicPage(w, r, auth, nil)
}

func (a *API) handlePutSitePublicPage(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	if siteID, ok := parseSiteID(w, r); ok {
		a.putPublicPage(w, r, auth, &siteID)
	}
}

func (a *API) putPublicPage(w http.ResponseWriter, r *http.Request, auth store.AuthSession, siteID *uuid.UUID) {
	var appearance publicpage.Appearance
	if siteID == nil {
		var legacy legacyPublicPageAppearance
		if !httprequest.DecodeJSON(w, r, &legacy, false) {
			return
		}
		appearance = publicpage.Appearance{ColorScheme: legacy.ColorScheme, Background: legacy.Background}
	} else if !httprequest.DecodeJSON(w, r, &appearance, false) {
		return
	}
	expected, err := requireDigestIfMatch(w, r)
	if err != nil {
		return
	}
	var digest string
	if err := a.store.WithPublicPageOwnerSession(r.Context(), auth, siteID, func() error {
		if a.cfg.PublicPage == nil {
			return publicpage.ErrUnavailable
		}
		var err error
		if siteID == nil {
			digest, err = a.cfg.PublicPage.Save(appearance, expected)
		} else {
			appearance, digest, err = a.cfg.PublicPage.SavePage(appearance, expected)
		}
		return err
	}); err != nil {
		a.publicPageError(w, r, err)
		return
	}
	writePublicPage(w, appearance, digest, siteID == nil)
}

func (a *API) publicPageError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeSiteLookupError(w, err)
	case errors.Is(err, store.ErrOperatorForbidden):
		httprequest.WriteProblem(w, http.StatusForbidden, "forbidden", "A platform administrator who owns the public page site is required.")
	case errors.Is(err, store.ErrConflict):
		httprequest.WriteProblem(w, http.StatusServiceUnavailable, "public_page_unavailable", "The Caddy public page is absent from the synchronized inventory.")
	case errors.Is(err, publicpage.ErrUnavailable):
		if err != publicpage.ErrUnavailable {
			a.logger.Error("public page publication unavailable", "error", err)
		}
		httprequest.WriteProblem(w, http.StatusServiceUnavailable, "public_page_unavailable", "The public page publication directory is unavailable.")
	case errors.Is(err, publicpage.ErrInvalid):
		httprequest.WriteProblem(w, http.StatusBadRequest, "validation_error", "Use a valid title, notice and supported page options.")
	case errors.Is(err, publicpage.ErrStale):
		httprequest.WriteProblem(w, http.StatusPreconditionFailed, "precondition_failed", "The public page appearance changed. Reload the settings before saving.")
	default:
		a.adminError(w, r, err)
	}
}
