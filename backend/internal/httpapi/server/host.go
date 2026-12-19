package server

import (
	"net/http"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/hostinfo"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

const hostAPI = "/api/v1/admin/server"

func (a *API) handleHostInfo(w http.ResponseWriter, r *http.Request, _ store.AuthSession) {
	snapshot, err := hostinfo.Sample(r.Context(), a.cfg.BuildsRoot, a.cfg.ReleasesRoot)
	if err != nil {
		return
	}
	httprequest.WriteJSON(w, http.StatusOK, snapshot)
}
