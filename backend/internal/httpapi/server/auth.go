package server

import (
	"encoding/json"
	"errors"
	"net/http"

	webauthnlib "github.com/go-webauthn/webauthn/webauthn"
	"github.com/google/uuid"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/wa"
)

// ceremonyDone is the response body of a completed registration, login, or
// code redemption: the signed-in user, the stable CSRF token the client
// echoes on mutating requests, the resulting session scope, and whether the
// account now owns a credential for the current relying party.
type ceremonyDone struct {
	User         userDTO `json:"user"`
	CSRFToken    string  `json:"csrfToken"`
	SessionScope string  `json:"sessionScope"`
	PasskeyBound bool    `json:"passkeyBound"`
}

// sessionResponse is the GET /api/v1/session body. An authenticated caller
// receives the session's stable CSRF token, identical across reads and tabs.
// platformInitialized tells an anonymous browser whether the CLI first-run
// binding already happened, so the login page can show the exact
// initialization guidance instead of a dead login form. sessionScope and
// passkeyBound separate identity confirmation from business admission; an
// account without a credential for the current RP holds a restricted session
// that may only complete the binding ceremony. passkeyAvailable reports
// whether this deployment's relying party can serve ceremonies at all.
type sessionResponse struct {
	Authenticated       bool     `json:"authenticated"`
	User                *userDTO `json:"user,omitempty"`
	CSRFToken           string   `json:"csrfToken,omitempty"`
	PlatformInitialized bool     `json:"platformInitialized"`
	SessionScope        string   `json:"sessionScope,omitempty"`
	PasskeyBound        bool     `json:"passkeyBound"`
	PasskeyAvailable    bool     `json:"passkeyAvailable"`
}

// consumeAuthState resolves and atomically consumes the ceremony cookie.
// Every failure path is an indistinguishable 401 so challenge lifetime and
// replay state cannot be probed.
func (a *API) consumeAuthState(w http.ResponseWriter, r *http.Request, kind string) (store.AuthState, bool) {
	invalid := func() {
		httprequest.WriteProblem(w, http.StatusUnauthorized, "challenge_invalid", "The authentication challenge is unknown, expired, or already used.")
	}
	cookie, err := uniqueCookie(r, a.authTxCookieName())
	if err != nil || cookie.Value == "" {
		invalid()
		return store.AuthState{}, false
	}
	id, err := uuid.Parse(cookie.Value)
	if err != nil {
		invalid()
		return store.AuthState{}, false
	}
	state, err := a.store.AuthStates.Consume(r.Context(), id)
	if err != nil || state.Kind != kind {
		invalid()
		return store.AuthState{}, false
	}
	return state, true
}

// handleRegisterOptions starts passkey enrollment for a CLI-issued permit.
func (a *API) handleRegisterOptions(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Permit string `json:"permit"`
	}
	if !httprequest.DecodeJSON(w, r, &req, false) {
		return
	}
	initialized, err := a.store.Users.HasInitializedUser(r.Context())
	if err != nil {
		a.logger.Error("check platform initialization", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to start registration.")
		return
	}
	if initialized {
		httprequest.WriteProblem(w, http.StatusConflict, "bootstrap_closed", "An administrator is already registered; enrollment is closed.")
		return
	}
	permitID, userID, err := a.store.Permits.BeginAttempt(r.Context(), req.Permit)
	if err != nil {
		httprequest.WriteProblem(w, http.StatusBadRequest, "invalid_permit", "The enrollment permit is unknown, expired, or exhausted.")
		return
	}
	user, err := a.store.Users.GetByID(r.Context(), userID)
	if err != nil {
		httprequest.WriteProblem(w, http.StatusBadRequest, "invalid_permit", "The enrollment permit is unknown, expired, or exhausted.")
		return
	}

	a.store.AuthStates.PurgeExpired(r.Context())
	creation, sessionData, err := a.wa.BeginRegistration(&wa.User{Profile: user})
	if err != nil {
		a.logger.Error("begin registration", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to start registration.")
		return
	}
	data, err := json.Marshal(sessionData)
	if err != nil {
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to start registration.")
		return
	}
	stateID, err := a.store.AuthStates.Create(r.Context(), "register", &userID, &permitID, nil, data, a.cfg.ChallengeTTL)
	if err != nil {
		a.logger.Error("store auth state", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to start registration.")
		return
	}
	a.setAuthTxCookie(w, stateID)
	httprequest.WriteJSON(w, http.StatusOK, creation)
}

// handleRegisterVerify verifies the attestation and completes enrollment in
// one transaction: permit validity, first-administrator exclusivity,
// credential write, and user activation commit or roll back together, so two
// concurrent completions can never both succeed.
func (a *API) handleRegisterVerify(w http.ResponseWriter, r *http.Request) {
	if !httprequest.ReadStrictBody(w, r) {
		return
	}
	state, ok := a.consumeAuthState(w, r, "register")
	if !ok {
		return
	}
	if state.UserID == nil || state.PermitID == nil {
		httprequest.WriteProblem(w, http.StatusUnauthorized, "challenge_invalid", "The authentication challenge is unknown, expired, or already used.")
		return
	}
	user, err := a.store.Users.GetByID(r.Context(), *state.UserID)
	if err != nil {
		httprequest.WriteProblem(w, http.StatusUnauthorized, "challenge_invalid", "The authentication challenge is unknown, expired, or already used.")
		return
	}

	var sessionData webauthnlib.SessionData
	if err := json.Unmarshal(state.Data, &sessionData); err != nil {
		httprequest.WriteProblem(w, http.StatusUnauthorized, "challenge_invalid", "The authentication challenge is unknown, expired, or already used.")
		return
	}
	credential, err := a.wa.FinishRegistration(&wa.User{Profile: user}, sessionData, r)
	if err != nil {
		a.logger.Warn("registration rejected", "error", err)
		httprequest.WriteProblem(w, http.StatusUnauthorized, "credential_rejected", "The passkey registration response failed verification.")
		return
	}

	pk := wa.FromCredential(user.ID, credential)
	pk.RPID = a.cfg.RPID
	user, err = a.store.CompleteEnrollment(r.Context(), *state.PermitID, user, pk)
	switch {
	case err == nil:
	case errors.Is(err, store.ErrPermitUsed):
		httprequest.WriteProblem(w, http.StatusConflict, "permit_used", "The enrollment permit has already been used.")
		return
	case errors.Is(err, store.ErrPermitExpired):
		httprequest.WriteProblem(w, http.StatusConflict, "permit_expired", "The enrollment permit expired during enrollment.")
		return
	case errors.Is(err, store.ErrBootstrapClosed):
		httprequest.WriteProblem(w, http.StatusConflict, "bootstrap_closed", "An administrator is already registered; enrollment is closed.")
		return
	default:
		a.logger.Error("complete enrollment", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to complete registration.")
		return
	}
	a.finishLogin(w, r, user, credential.ID)
}

// handleLoginOptions starts a discoverable-credential (passkey) login.
func (a *API) handleLoginOptions(w http.ResponseWriter, r *http.Request) {
	var req struct{}
	if !httprequest.DecodeJSON(w, r, &req, true) {
		return
	}
	a.store.AuthStates.PurgeExpired(r.Context())
	assertion, sessionData, err := a.wa.BeginDiscoverableLogin()
	if err != nil {
		a.logger.Error("begin discoverable login", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to start login.")
		return
	}
	data, err := json.Marshal(sessionData)
	if err != nil {
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to start login.")
		return
	}
	stateID, err := a.store.AuthStates.Create(r.Context(), "login", nil, nil, nil, data, a.cfg.ChallengeTTL)
	if err != nil {
		a.logger.Error("store auth state", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to start login.")
		return
	}
	a.setAuthTxCookie(w, stateID)
	httprequest.WriteJSON(w, http.StatusOK, assertion)
}

// handleLoginVerify verifies a discoverable assertion, updates the signature
// counter, and opens a session.
func (a *API) handleLoginVerify(w http.ResponseWriter, r *http.Request) {
	if !httprequest.ReadStrictBody(w, r) {
		return
	}
	state, ok := a.consumeAuthState(w, r, "login")
	if !ok {
		return
	}
	var sessionData webauthnlib.SessionData
	if err := json.Unmarshal(state.Data, &sessionData); err != nil {
		httprequest.WriteProblem(w, http.StatusUnauthorized, "challenge_invalid", "The authentication challenge is unknown, expired, or already used.")
		return
	}

	lookupUser := func(rawID, userHandle []byte) (webauthnlib.User, error) {
		user, err := a.store.Users.GetByHandle(r.Context(), userHandle)
		if err != nil {
			return nil, errors.New("unknown user handle")
		}
		if user.Status != model.UserStatusActive {
			return nil, errors.New("user is not active")
		}
		passkeys, err := a.store.Passkeys.ListByUser(r.Context(), user.ID)
		if err != nil {
			return nil, errors.New("credential lookup failed")
		}
		credentials := make([]webauthnlib.Credential, 0, len(passkeys))
		for _, pk := range passkeys {
			credentials = append(credentials, wa.ToCredential(pk))
		}
		return &wa.User{Profile: user, Credentials: credentials}, nil
	}

	user, credential, err := a.wa.FinishPasskeyLogin(lookupUser, sessionData, r)
	if err != nil {
		a.logger.Warn("login rejected", "error", err)
		httprequest.WriteProblem(w, http.StatusUnauthorized, "credential_rejected", "The passkey login response failed verification.")
		return
	}
	if err := a.store.Passkeys.UpdateAfterLogin(r.Context(), credential.ID,
		credential.Authenticator.SignCount, credential.Flags.BackupState, credential.Flags.UserVerified); err != nil {
		a.logger.Error("update passkey", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to complete login.")
		return
	}
	waUser, _ := user.(*wa.User)
	if waUser == nil {
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to complete login.")
		return
	}
	a.finishLogin(w, r, waUser.Profile, credential.ID)
}

// finishLogin issues the session cookie and returns the ceremony response.
// Permit enrollment and discoverable passkey login always mint full sessions:
// both prove a credential registered under the current relying party.
func (a *API) finishLogin(w http.ResponseWriter, r *http.Request, user model.User, credentialID []byte) {
	token, csrf, _, err := a.store.Sessions.CreateForPasskey(r.Context(), user.ID, a.cfg.RPID, credentialID, a.cfg.SessionTTL)
	if errors.Is(err, store.ErrConflict) {
		a.clearAuthTxCookie(w)
		httprequest.WriteProblem(w, http.StatusUnauthorized, "credential_rejected", "The passkey login response failed verification.")
		return
	}
	if err != nil {
		a.logger.Error("create session", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to complete authentication.")
		return
	}
	a.setSessionCookie(w, token, a.cfg.SessionTTL)
	setAuditActor(r, user)
	a.clearAuthTxCookie(w)
	httprequest.WriteJSON(w, http.StatusOK, ceremonyDone{User: toUserDTO(user), CSRFToken: csrf, SessionScope: model.SessionKindFull, PasskeyBound: true})
}

// handleSession reports the current session. The CSRF token is stable for
// the lifetime of the session, so concurrent tabs all stay writable.
func (a *API) handleSession(w http.ResponseWriter, r *http.Request) {
	initialized, err := a.store.Users.HasInitializedUser(r.Context())
	if err != nil {
		a.logger.Error("check platform initialization", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to read the session.")
		return
	}
	available := a.wa != nil
	cookie, err := uniqueCookie(r, a.sessionCookieName())
	if err != nil || cookie.Value == "" {
		httprequest.WriteJSON(w, http.StatusOK, sessionResponse{Authenticated: false, PlatformInitialized: initialized, PasskeyAvailable: available})
		return
	}
	auth, err := a.store.Sessions.GetAndTouch(r.Context(), sha256Sum64(cookie.Value))
	if err != nil {
		a.clearSessionCookie(w)
		httprequest.WriteJSON(w, http.StatusOK, sessionResponse{Authenticated: false, PlatformInitialized: initialized, PasskeyAvailable: available})
		return
	}
	bound, err := a.store.Passkeys.CountByUserRP(r.Context(), auth.User.ID, a.cfg.RPID)
	if err != nil {
		a.logger.Error("count passkeys", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to read the session.")
		return
	}
	dto := toUserDTO(auth.User)
	httprequest.WriteJSON(w, http.StatusOK, sessionResponse{
		Authenticated:       true,
		User:                &dto,
		CSRFToken:           auth.Session.CSRFToken,
		PlatformInitialized: initialized,
		SessionScope:        auth.Session.Kind,
		PasskeyBound:        bound > 0,
		PasskeyAvailable:    available,
	})
}

// handleLogout revokes the session server-side and clears the cookie.
func (a *API) handleLogout(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	if err := a.store.Sessions.Revoke(r.Context(), auth.Session.ID); err != nil {
		a.logger.Error("revoke session", "error", err)
		httprequest.WriteProblem(w, http.StatusInternalServerError, "internal_error", "Failed to log out.")
		return
	}
	a.clearSessionCookie(w)
	w.WriteHeader(http.StatusNoContent)
}
