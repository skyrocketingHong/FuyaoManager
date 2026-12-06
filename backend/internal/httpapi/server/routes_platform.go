package server

import "net/http"

func (a *API) routesPlatform() []RouteSpec {
	return []RouteSpec{
		{http.MethodGet, "/api/v1/version", "getApplicationVersion", a.handleApplicationVersion},
		{http.MethodGet, "/api/v1/admin/updates", "getPlatformUpdates", a.requireFullScope(a.adminRoute(a.handlePlatformUpdates))},
		{http.MethodPost, "/api/v1/admin/updates", "managePlatformUpdates", a.requireFullScope(a.withCSRF(a.adminRoute(a.handleUpdateAction)))},
		{http.MethodGet, radarAPI, "getRadarService", a.requireFullScope(a.adminRoute(a.handleRadarStatus))},
		{http.MethodGet, radarAPI + "/logs", "getRadarServiceLogs", a.requireFullScope(a.adminRoute(a.handleRadarLogs))},
		{http.MethodGet, radarAPI + "/files", "getRadarServiceFiles", a.requireFullScope(a.adminRoute(a.handleRadarFiles))},
		{http.MethodPost, radarAPI + "/actions", "manageRadarService", a.requireFullScope(a.withCSRF(a.adminRoute(a.handleRadarAction)))},
		{http.MethodGet, "/api/v1/admin/public-page", "getAdminPublicPage", a.requireFullScope(a.adminRoute(a.handleGetAdminPublicPage))},
		{http.MethodPut, "/api/v1/admin/public-page", "putAdminPublicPage", a.requireFullScope(a.withCSRF(a.adminRoute(a.handlePutAdminPublicPage)))},
		{http.MethodGet, "/{previewHost}/{path...}", "getPreviewWrapper", a.handlePreviewWrapper},
		{http.MethodGet, "/api/v1/openapi", "getOpenAPI", a.requireFullScope(a.handleOpenAPI)},
	}
}
