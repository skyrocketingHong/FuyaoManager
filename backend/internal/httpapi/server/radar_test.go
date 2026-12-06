package server

import (
	"context"
	"net/http"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/db"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/radar"
)

func TestRadarServiceRequiresFullAdministratorAndCSRF(t *testing.T) {
	var calls atomic.Int32
	filesDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(filesDir, "all.ics"), []byte("BEGIN:VCALENDAR"), 0600); err != nil {
		t.Fatal(err)
	}
	env := setupApply(t, func(ctx context.Context, env *testEnv) {
		if _, err := db.ApplyMigrations(ctx, env.pool); err != nil {
			t.Fatal(err)
		}
		env.mutateConfig = func(cfg *Config) {
			cfg.RadarFilesDir = filesDir
			cfg.RadarControl = func(_ context.Context, req radar.Request) (radar.Result, error) {
				calls.Add(1)
				switch req.Op {
				case "logs":
					if req.Source != "deployment" || req.Tail != 5 {
						t.Errorf("unexpected log request %+v", req)
					}
					return radar.Result{Logs: &radar.Logs{Text: "operation log"}}, nil
				case "action":
					if req.Action == "restart" {
						return radar.Result{}, radar.ErrBusy
					}
					return radar.Result{Status: &radar.Status{Configured: true, State: "stopped", Deployment: "running", Operation: req.Action}}, nil
				default:
					return radar.Result{Status: &radar.Status{Configured: true, State: "running", Deployment: "succeeded"}}, nil
				}
			}
		}
	})
	owner, admin := adminClient(env)
	_, token, csrf := env.createUserSession("radar-member")
	restricted, restrictedCSRF, _, err := env.store.Sessions.CreateWithKind(t.Context(), owner.ID, model.SessionKindRestricted, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	for _, endpoint := range []string{radarAPI, radarAPI + "/logs", radarAPI + "/files"} {
		adminRequest(t, env.newClient(), "GET", endpoint, nil, 401)
		adminRequest(t, env.clientFor(token, csrf), "GET", endpoint, nil, 403)
		adminRequest(t, env.clientFor(restricted, restrictedCSRF), "GET", endpoint, nil, 403)
	}
	actions := radarAPI + "/actions"
	deploy := map[string]string{"action": "deploy"}
	adminRequest(t, env.clientFor(token, csrf), "POST", actions, deploy, 403)
	adminRequest(t, env.clientFor(admin.token, ""), "POST", actions, deploy, 403)
	adminRequest(t, admin, "POST", actions, map[string]string{"action": "shell"}, 400)
	adminRequest(t, admin, "GET", radarAPI+"/logs?tail=501", nil, 400)
	adminRequest(t, admin, "GET", radarAPI+"/logs?source=journal", nil, 400)
	if calls.Load() != 0 {
		t.Fatal("an invalid or unauthorized request reached the host capability")
	}

	adminRequest(t, admin, "GET", radarAPI, nil, 200)
	_, raw := adminRequest(t, admin, "GET", radarAPI+"/logs?source=deployment&tail=5", nil, 200)
	var logs radar.Logs
	decodeJSONBody(t, raw, &logs)
	if logs.Text != "operation log" {
		t.Fatalf("unexpected logs: %+v", logs)
	}
	_, raw = adminRequest(t, admin, "GET", radarAPI+"/files?path=all.ics", nil, 200)
	var files radar.Files
	decodeJSONBody(t, raw, &files)
	if files.Text == nil || *files.Text != "BEGIN:VCALENDAR" {
		t.Fatalf("unexpected file preview: %+v", files)
	}
	adminRequest(t, admin, "GET", radarAPI+"/files?path=../config.yaml", nil, 404)
	adminRequest(t, admin, "POST", actions, map[string]string{"action": "restart"}, 409)
	_, raw = adminRequest(t, admin, "POST", actions, deploy, http.StatusAccepted)
	var status radar.Status
	decodeJSONBody(t, raw, &status)
	if status.Operation != "deploy" || status.Deployment != "running" {
		t.Fatalf("unexpected operation receipt: %+v", status)
	}
	var resourceID, action string
	err = env.pool.QueryRow(t.Context(), `SELECT resource_id, details->>'after' FROM audit_events
		WHERE operation='manageRadarService' AND status=202`).Scan(&resourceID, &action)
	if err != nil || resourceID != "apple-watch-challenge-radar" || action != "deploy" {
		t.Fatalf("operation audit missing: %q %q %v", resourceID, action, err)
	}
}

func TestRadarServiceUnconfigured(t *testing.T) {
	env := setup(t)
	_, admin := adminClient(env)
	_, raw := adminRequest(t, admin, "GET", radarAPI, nil, 200)
	var status radar.Status
	decodeJSONBody(t, raw, &status)
	if status.Configured || status.State != "unavailable" || status.Deployment != "idle" {
		t.Fatalf("unexpected unconfigured result: %+v", status)
	}
	adminRequest(t, admin, "GET", radarAPI+"/files", nil, 503)
	adminRequest(t, admin, "POST", radarAPI+"/actions", map[string]string{"action": "deploy"}, 503)
}
