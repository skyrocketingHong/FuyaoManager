package caddymanage

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

type appFixture struct {
	*fakeRunner
	base          []byte
	failReadback  bool
	failBefore    bool
	nonPersistent bool
	patches       int
}

func (r *appFixture) sourceJSON(context.Context, string) ([]byte, error) { return r.base, nil }
func (r *appFixture) activeJSON(context.Context) ([]byte, string, error) {
	if r.failReadback && r.patches > 0 {
		return nil, "", ErrUnavailable
	}
	return r.active, "etag", nil
}
func (r *appFixture) validateNative(_ context.Context, config []byte) error {
	if r.failValidate || !bytes.Contains(config, []byte("private-route")) {
		return ErrValidation
	}
	return nil
}
func (r *appFixture) resuming(context.Context) bool { return !r.nonPersistent }
func (r *appFixture) patchApps(_ context.Context, tag string, apps []byte) error {
	r.patches++
	if tag != "etag" || r.failBefore {
		return ErrConflict
	}
	var root map[string]json.RawMessage
	_ = json.Unmarshal(r.active, &root)
	root["apps"] = apps
	r.active, _ = json.Marshal(root)
	// A successful patch with a lost reply must be recognized by readback.
	return ErrUnavailable
}

const appTestSchema = `{"type":"object","additionalProperties":false,"properties":{"grace_period":{"type":"string","pattern":"^[0-9]+s$"},"servers":{"type":"object","additionalProperties":false,"properties":{"srv0":{"type":"object","additionalProperties":false,"properties":{"max_header_bytes":{"type":"integer","minimum":1024}}}}}}}`

func appSetup(t *testing.T) (*Engine, *appFixture) {
	t.Helper()
	f := setupEngine(t)
	r := &appFixture{fakeRunner: f.runner, base: []byte(`{"admin":{"listen":"private-socket"},"apps":{"http":{"servers":{"srv0":{"routes":[{"key":"private-route"}],"max_header_bytes":2048}}},"private":{"token":"private-key"}}}`)}
	r.active = r.base
	f.engine.runner = r
	p := appPolicy{MasterFile: f.reg.MasterFile, Apps: map[string]json.RawMessage{"http": json.RawMessage(appTestSchema)}}
	if err := f.engine.writeRecord(filepath.Join(filepath.Dir(f.engine.registryRoot), "apps.json"), p); err != nil {
		t.Fatal(err)
	}
	return f.engine, r
}

func TestAppSettingsProtectUnownedConfigAndRecoverReceipts(t *testing.T) {
	e, r := appSetup(t)
	ctx := t.Context()
	read := Request{Operation: "apps-read"}
	start, err := e.Run(ctx, read)
	if err != nil {
		t.Fatal(err)
	}
	wire, _ := json.Marshal(start)
	if bytes.Contains(wire, []byte("private")) || !strings.Contains(start.Apps.Sections[0].Effective, "2048") {
		t.Fatalf("bad projection %s", wire)
	}
	change := Request{Operation: "apps-validate", ExpectedDigest: start.SourceDigest, App: &AppChange{Name: "http", JSON: `{"servers":{"srv0":{"max_header_bytes":4096}}}`}}
	preview, err := e.Run(ctx, change)
	if err != nil || r.patches != 0 {
		t.Fatalf("invalid preview %v", err)
	}
	change.App.Preview = preview.Apps.Preview
	change.Operation = "apps-apply"
	r.failReadback = true
	if _, err = e.Run(ctx, change); !errors.Is(err, ErrUnavailable) {
		t.Fatal(err)
	}
	if _, err = e.withApps(r.base); !errors.Is(err, ErrConflict) {
		t.Fatal("pending state did not block site publication")
	}
	r.failReadback = false
	after, err := e.Run(ctx, read)
	if err != nil || after.Apps.LastApplied != change.App.Preview || after.Apps.Sections[0].Previous != "{}" {
		t.Fatalf("missing recovered receipt %#v %v", after.Apps, err)
	}
	if _, err = e.Run(ctx, change); !errors.Is(err, ErrConflict) || r.patches != 1 {
		t.Fatalf("stale configuration was reapplied %v", err)
	}
	composed, err := e.withApps(r.base)
	if err != nil || !bytes.Contains(composed, []byte("private-route")) || !bytes.Contains(composed, []byte("private-key")) || !bytes.Contains(composed, []byte("4096")) {
		t.Fatalf("lost sibling settings: %s", composed)
	}
	change = Request{Operation: "apps-validate", ExpectedDigest: after.SourceDigest, App: &AppChange{Name: "http", JSON: after.Apps.Sections[0].Previous}}
	revert, err := e.Run(ctx, change)
	if err != nil {
		t.Fatal(err)
	}
	change.Operation = "apps-apply"
	change.App.Preview = revert.Apps.Preview
	result, err := e.Run(ctx, change)
	if err != nil || !strings.Contains(result.Apps.Sections[0].Effective, "2048") {
		t.Fatalf("restore failed %v", err)
	}
}

func TestAppSettingsRejectUnreviewedOrOutOfPolicyChanges(t *testing.T) {
	e, r := appSetup(t)
	ctx := t.Context()
	read, err := e.Run(ctx, Request{Operation: "apps-read"})
	if err != nil {
		t.Fatal(err)
	}
	request := Request{Operation: "apps-validate", ExpectedDigest: read.SourceDigest, App: &AppChange{Name: "http"}}
	for _, text := range []string{`{"servers":{"srv0":{"routes":[]}}}`, `{"servers":{"srv0":{"max_header_bytes":12}}}`, `{"grace_period":"2s","grace_period":"1s"}`, `{"grace_period":123}`, `{"admin":{"disabled":true}}`, `null`, `[]`} {
		request.App.JSON = text
		if _, err = e.Run(ctx, request); err == nil {
			t.Fatalf("accepted %s", text)
		}
	}
	request.App.JSON = `{"grace_period":"2s"}`
	r.failValidate = true
	if _, err = e.Run(ctx, request); !errors.Is(err, ErrValidation) {
		t.Fatal(err)
	}
	r.failValidate = false
	preview, err := e.Run(ctx, request)
	if err != nil {
		t.Fatal(err)
	}
	request.Operation = "apps-apply"
	request.App.Preview = preview.Apps.Preview
	request.App.JSON = `{"grace_period":"3s"}`
	if _, err = e.Run(ctx, request); !errors.Is(err, ErrConflict) {
		t.Fatalf("unexpected result %v", err)
	}
	request.App.JSON = `{"grace_period":"2s"}`
	r.nonPersistent = true
	if _, err = e.Run(ctx, request); !errors.Is(err, ErrPermission) {
		t.Fatal(err)
	}
	r.nonPersistent = false
	if r.patches != 0 {
		t.Fatal("rejected changes reached the runtime")
	}
	r.failBefore = true
	if _, err = e.Run(ctx, request); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	if _, err = e.withApps(r.base); err != nil {
		t.Fatalf("a rejected patch blocked further operations: %v", err)
	}
	r.active = []byte(`{"apps":{"http":{}}}`)
	if _, err = e.Run(ctx, request); !errors.Is(err, ErrConflict) || r.patches != 1 {
		t.Fatal("drift was not rejected")
	}
}

func TestNativeCaddyAppETagAndPatch(t *testing.T) {
	f := startEntranceCaddy(t, nil)
	active, tag, err := adminConfig(f.ctx, f.runner.socket, "", nil)
	if err != nil || tag == "" {
		t.Fatal("missing Caddy ETag", err)
	}
	var root map[string]json.RawMessage
	if err = json.Unmarshal(active, &root); err != nil {
		t.Fatal(err)
	}
	var apps map[string]map[string]json.RawMessage
	if err = json.Unmarshal(root["apps"], &apps); err != nil {
		t.Fatal(err)
	}
	apps["http"]["grace_period"] = json.RawMessage(`"12s"`)
	root["apps"], _ = json.Marshal(apps)
	candidate, _ := json.Marshal(root)
	cmd := exec.CommandContext(f.ctx, f.runner.binary, "validate", "--config", "-")
	cmd.Env = f.runner.env
	cmd.Stdin = bytes.NewReader(candidate)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("native validation: %v %s", err, out)
	}
	if _, _, err = adminConfig(f.ctx, f.runner.socket, tag, root["apps"]); err != nil {
		t.Fatalf("native patch failed %v", err)
	}
	if _, _, err = adminConfig(f.ctx, f.runner.socket, tag, root["apps"]); !errors.Is(err, ErrConflict) {
		t.Fatalf("stale ETag accepted %v", err)
	}
	now, _, err := adminConfig(f.ctx, f.runner.socket, "", nil)
	hash, _ := canonicalConfigDigest(now, nil)
	if err != nil || !matchesActive(candidate, hash) {
		t.Fatalf("unexpected native readback: %v", err)
	}
}
