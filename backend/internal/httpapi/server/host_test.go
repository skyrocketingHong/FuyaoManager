package server

import (
	"testing"
	"time"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/hostinfo"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
)

func TestServerParametersRequireFullAdmin(t *testing.T) {
	env := setup(t)
	owner, admin := adminClient(env)
	_, token, csrf := env.createUserSession("host-member")
	restricted, restrictedCSRF, _, err := env.store.Sessions.CreateWithKind(t.Context(), owner.ID, model.SessionKindRestricted, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	adminRequest(t, env.newClient(), "GET", hostAPI, nil, 401)
	adminRequest(t, env.clientFor(token, csrf), "GET", hostAPI, nil, 403)
	adminRequest(t, env.clientFor(restricted, restrictedCSRF), "GET", hostAPI, nil, 403)
	h, raw := adminRequest(t, admin, "GET", hostAPI, nil, 200)
	var snapshot hostinfo.Snapshot
	decodeJSONBody(t, raw, &snapshot)
	if h.Get("Cache-Control") != "no-store" || snapshot.SampledAt.IsZero() || snapshot.MaxProcs < 1 || snapshot.Networks == nil || len(snapshot.Disks) == 0 {
		t.Fatalf("incomplete snapshot: %s", raw)
	}
}
