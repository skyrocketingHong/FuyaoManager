// Package httpapi is the import entry of the management HTTP API: WebAuthn
// ceremonies, cookie sessions with CSRF/Origin enforcement, and site
// settings with optimistic concurrency. The handler implementation and its
// integration tests live in server/; httprequest/ holds the JSON document
// helpers and ui/ serves the built admin console.
package httpapi

import (
	"log/slog"
	"net/http"

	webauthnlib "github.com/go-webauthn/webauthn/webauthn"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/server"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/ui"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

type (
	API                  = server.API
	Config               = server.Config
	BuildEnqueuer        = server.BuildEnqueuer
	ContentStore         = server.ContentStore
	EdgeManager          = server.EdgeManager
	PreviewIssuer        = server.PreviewIssuer
	PublishedOrigins     = server.PublishedOrigins
	Publisher            = server.Publisher
	SiteProvisioner      = server.SiteProvisioner
	ThemeConfigValidator = server.ThemeConfigValidator
)

// New assembles the handler with its middleware chain.
func New(st *store.Store, wa *webauthnlib.WebAuthn, cfg Config, logger *slog.Logger) http.Handler {
	return server.New(st, wa, cfg, logger)
}

// WithUI serves the built admin console for non-API paths and delegates
// everything under /api/ and /preview/ to the management API.
var WithUI = ui.Handler

// WithUIDecorations also serves the operator-installed decoration releases.
var WithUIDecorations = ui.HandlerWithDecorations
