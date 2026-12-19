package caddymanage

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
)

// Only the root-owned policy chooses which app properties are delegated.
// The wire format uses JSON text to preserve native integers beyond JS's safe range.
type AppChange struct {
	Name    string `json:"name"`
	JSON    string `json:"json"`
	Preview string `json:"preview,omitempty"`
}

type AppSection struct {
	Name      string          `json:"name"`
	Schema    json.RawMessage `json:"schema"`
	JSON      string          `json:"json"`
	Effective string          `json:"effective"`
	Previous  string          `json:"previous,omitempty"`
}

type AppDocument struct {
	Sections    []AppSection `json:"sections"`
	Durable     bool         `json:"durable"`
	AppliedAt   string       `json:"appliedAt,omitempty"`
	LastApplied string       `json:"lastApplied,omitempty"`
	Preview     string       `json:"preview,omitempty"`
}

type appPolicy struct {
	MasterFile string                     `json:"masterFile"`
	Apps       map[string]json.RawMessage `json:"apps"`
}

type appVersion struct {
	Values      map[string]json.RawMessage `json:"values"`
	Previous    map[string]json.RawMessage `json:"previous"`
	AppliedAt   string                     `json:"appliedAt,omitempty"`
	LastApplied string                     `json:"lastApplied,omitempty"`
}

type appRecord struct {
	Current appVersion  `json:"current"`
	Pending *appVersion `json:"pending,omitempty"`
}

type appRunner interface {
	sourceJSON(context.Context, string) ([]byte, error)
	activeJSON(context.Context) ([]byte, string, error)
	validateNative(context.Context, []byte) error
	patchApps(context.Context, string, []byte) error
	resuming(context.Context) bool
}

func (e *Engine) appFile() string { return filepath.Join(e.stateRoot, "apps", "state.json") }

func (e *Engine) appRecord() (appRecord, error) {
	var record appRecord
	if err := e.readRecord(e.appFile(), &record); err != nil && !os.IsNotExist(err) {
		return record, err
	}
	if record.Current.Values == nil {
		record.Current.Values = make(map[string]json.RawMessage)
	}
	if record.Current.Previous == nil {
		record.Current.Previous = make(map[string]json.RawMessage)
	}
	return record, nil
}

func (e *Engine) appPolicy() (appPolicy, error) {
	var p appPolicy
	raw, err := e.trustedFile(filepath.Join(filepath.Dir(e.registryRoot), "apps.json"))
	if err != nil {
		if os.IsNotExist(err) {
			return p, ErrNotRegistered
		}
		return p, ErrPermission
	}
	if caddyconfig.ValidateJSON(raw) != nil || strictJSON(raw, &p) != nil || len(p.Apps) == 0 || len(p.Apps) > 64 {
		return p, ErrPermission
	}
	if _, err := e.trustedFile(p.MasterFile); err != nil {
		return p, ErrPermission
	}
	for name, schema := range p.Apps {
		if !keyPattern.MatchString(name) || !closedAppSchema(schema) {
			return p, ErrPermission
		}
	}
	return p, nil
}

// Settings are sparse objects. Arrays are atomic and limited to scalar items.
// No wildcard paths, external schemas or implicit delegation of unknown keys.
func closedAppSchema(raw json.RawMessage) bool {
	var rule struct {
		Type       string                     `json:"type"`
		Additional *bool                      `json:"additionalProperties"`
		Properties map[string]json.RawMessage `json:"properties"`
	}
	if json.Unmarshal(raw, &rule) != nil || rule.Type != "object" || rule.Additional == nil || *rule.Additional || len(rule.Properties) == 0 {
		return false
	}
	for key, child := range rule.Properties {
		if key == "" || strings.HasPrefix(key, "@") || key == "..." {
			return false
		}
		var field struct {
			Type  string          `json:"type"`
			Items json.RawMessage `json:"items"`
		}
		if json.Unmarshal(child, &field) != nil {
			return false
		}
		if field.Type == "object" {
			if !closedAppSchema(child) {
				return false
			}
			continue
		}
		if field.Type == "array" {
			var item struct {
				Type string `json:"type"`
			}
			if json.Unmarshal(field.Items, &item) != nil {
				return false
			}
			field.Type = item.Type
		}
		if !oneOf(field.Type, "boolean", "integer", "number", "string") {
			return false
		}
	}
	return true
}

func decodeObject(raw []byte) (map[string]any, error) {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	var value map[string]any
	if decoder.Decode(&value) != nil || value == nil || decoder.Decode(new(any)) != io.EOF {
		return nil, ErrInvalidRequest
	}
	return value, nil
}

type noAppReferences struct{}

func (noAppReferences) Load(string) (any, error) { return nil, ErrPermission }

func validateApp(schema, raw json.RawMessage) (map[string]any, error) {
	rules, err := decodeObject(schema)
	if err != nil {
		return nil, ErrPermission
	}
	values, err := decodeObject(raw)
	if err != nil {
		return nil, err
	}
	compiler := jsonschema.NewCompiler()
	compiler.UseLoader(noAppReferences{})
	const resource = "urn:fuyao:caddy:app"
	if compiler.AddResource(resource, rules) != nil {
		return nil, ErrPermission
	}
	compiled, err := compiler.Compile(resource)
	if err != nil {
		return nil, ErrPermission
	}
	if compiled.Validate(values) != nil {
		return nil, ErrValidation
	}
	return values, nil
}

// Merge only explicitly delegated objects. Omitted fields revert to the adapted
// Caddyfile. Never replace a server's complete route list to change one timeout.
func mergeApp(dst, values map[string]any, schema json.RawMessage) error {
	var rule struct {
		Properties map[string]json.RawMessage `json:"properties"`
	}
	if json.Unmarshal(schema, &rule) != nil {
		return ErrPermission
	}
	for name, value := range values {
		child, ok := rule.Properties[name]
		if !ok {
			return ErrValidation
		}
		if object, ok := value.(map[string]any); ok {
			next, exists := dst[name].(map[string]any)
			if !exists && dst[name] != nil {
				return ErrConflict
			}
			if !exists {
				next = make(map[string]any)
			}
			if err := mergeApp(next, object, child); err != nil {
				return err
			}
			dst[name] = next
		} else {
			dst[name] = value
		}
	}
	return nil
}

func (p appPolicy) compose(base []byte, values map[string]json.RawMessage) ([]byte, error) {
	if len(values) == 0 {
		return base, nil
	}
	root, err := decodeObject(base)
	if err != nil {
		return nil, ErrValidation
	}
	apps, ok := root["apps"].(map[string]any)
	if !ok {
		return nil, ErrConflict
	}
	for name, raw := range values {
		schema, ok := p.Apps[name]
		if !ok {
			return nil, ErrPermission
		}
		value, err := validateApp(schema, raw)
		if err != nil {
			return nil, err
		}
		app, exists := apps[name].(map[string]any)
		if !exists && apps[name] != nil {
			return nil, ErrConflict
		}
		if !exists {
			app = make(map[string]any)
		}
		if err := mergeApp(app, value, schema); err != nil {
			return nil, err
		}
		apps[name] = app
	}
	return json.Marshal(root)
}

// Site publication, rollback and binary upgrades all consume the same overlay.
// Pending receipts must be reconciled before any other writer can proceed.
func (e *Engine) withApps(base []byte) ([]byte, error) {
	record, err := e.appRecord()
	if err != nil {
		return nil, err
	}
	if record.Pending != nil {
		return nil, ErrConflict
	}
	if len(record.Current.Values) == 0 {
		return base, nil
	}
	policy, err := e.appPolicy()
	if err != nil {
		return nil, err
	}
	return policy.compose(base, record.Current.Values)
}

func projectApp(value map[string]any, schema json.RawMessage) map[string]any {
	var rule struct {
		Properties map[string]json.RawMessage `json:"properties"`
	}
	_ = json.Unmarshal(schema, &rule)
	out := make(map[string]any)
	for name, child := range rule.Properties {
		current, ok := value[name]
		if !ok {
			continue
		}
		var field struct {
			Type string `json:"type"`
		}
		_ = json.Unmarshal(child, &field)
		switch field.Type {
		case "object":
			object, ok := current.(map[string]any)
			if ok {
				out[name] = projectApp(object, child)
			}
		case "array":
			if list, ok := current.([]any); ok && !slices.ContainsFunc(list, func(v any) bool {
				switch v.(type) {
				case string, bool, json.Number:
					return false
				}
				return true
			}) {
				out[name] = list
			}
		default:
			switch current.(type) {
			case string, bool, json.Number:
				out[name] = current
			}
		}
	}
	return out
}

func prettyApp(value any) string {
	data, _ := json.MarshalIndent(value, "", "  ")
	return string(data)
}

func appResult(p appPolicy, version appVersion, config []byte, revision string, durable bool) (Result, error) {
	root, err := decodeObject(config)
	if err != nil {
		return Result{}, ErrValidation
	}
	apps, _ := root["apps"].(map[string]any)
	doc := &AppDocument{Durable: durable, AppliedAt: version.AppliedAt, LastApplied: version.LastApplied}
	for name, schema := range p.Apps {
		current, _ := apps[name].(map[string]any)
		entry := AppSection{Name: name, Schema: schema, JSON: "{}", Effective: prettyApp(projectApp(current, schema))}
		if v := version.Values[name]; v != nil {
			entry.JSON = prettyApp(v)
		}
		if v := version.Previous[name]; v != nil {
			if _, err := validateApp(schema, v); err == nil {
				entry.Previous = prettyApp(v)
			}
		}
		doc.Sections = append(doc.Sections, entry)
	}
	slices.SortFunc(doc.Sections, func(a, b AppSection) int { return strings.Compare(a.Name, b.Name) })
	result := Result{Registered: true, SourceDigest: revision, Apps: doc}
	if data, err := json.Marshal(result); err != nil || len(data) > maxFileBytes-1024 {
		return Result{}, ErrUnavailable
	}
	return result, nil
}

func appRevision(p appPolicy, v appVersion, base []byte) string {
	data, _ := json.Marshal([]any{p, v, Digest(base)})
	return Digest(data)
}

func matchesActive(config []byte, activeDigest string) bool {
	digest, err := canonicalConfigDigest(config, nil)
	return err == nil && digest == activeDigest
}

func (e *Engine) runApps(ctx context.Context, req Request) (Result, error) {
	r, ok := e.runner.(appRunner)
	if !ok {
		return Result{}, ErrUnavailable
	}
	p, err := e.appPolicy()
	if err != nil {
		return Result{}, err
	}
	record, err := e.appRecord()
	if err != nil {
		return Result{}, err
	}
	base, err := r.sourceJSON(ctx, p.MasterFile)
	if err != nil {
		return Result{}, err
	}
	live, tag, err := r.activeJSON(ctx)
	if err != nil || tag == "" {
		return Result{}, ErrUnavailable
	}
	active, err := canonicalConfigDigest(live, nil)
	if err != nil {
		return Result{}, ErrUnavailable
	}
	current, err := p.compose(base, record.Current.Values)
	if err != nil {
		return Result{}, err
	}
	if record.Pending != nil {
		next, err := p.compose(base, record.Pending.Values)
		if err != nil {
			return Result{}, err
		}
		switch {
		case matchesActive(next, active):
			record.Current = *record.Pending
			current = next
		case !matchesActive(current, active):
			return Result{}, ErrConflict
		}
		record.Pending = nil
		if e.writeRecord(e.appFile(), record) != nil {
			return Result{}, ErrUnavailable
		}
	}
	if !matchesActive(current, active) {
		return Result{}, ErrConflict
	}
	var settings struct {
		Admin struct {
			Config struct {
				Persist *bool `json:"persist"`
			} `json:"config"`
		} `json:"admin"`
	}
	if json.Unmarshal(live, &settings) != nil {
		return Result{}, ErrValidation
	}
	persist := settings.Admin.Config.Persist
	durable := (persist == nil || *persist) && r.resuming(ctx)
	revision := appRevision(p, record.Current, base)
	if req.Operation == "apps-read" {
		return appResult(p, record.Current, current, revision, durable)
	}
	if req.ExpectedDigest != revision {
		return Result{}, ErrConflict
	}
	change := req.App
	schema, ok := p.Apps[change.Name]
	if !ok {
		return Result{}, ErrUnsupported
	}
	value, err := validateApp(schema, []byte(change.JSON))
	if err != nil {
		return Result{}, err
	}
	next := record.Current
	before := next.Values[change.Name]
	if before == nil {
		before = json.RawMessage("{}")
	}
	next.Values = maps.Clone(next.Values)
	next.Previous = maps.Clone(next.Previous)
	next.Previous[change.Name] = before
	if len(value) == 0 {
		delete(next.Values, change.Name)
	} else {
		next.Values[change.Name], _ = json.Marshal(value)
	}
	candidate, err := p.compose(base, next.Values)
	if err != nil {
		return Result{}, err
	}
	if matchesActive(candidate, active) {
		return Result{}, ErrInvalidRequest
	}
	if err = r.validateNative(ctx, candidate); err != nil {
		return Result{}, ErrValidation
	}
	proof, _ := json.Marshal([]any{revision, change.Name, next.Values, Digest(candidate)})
	preview := Digest(proof)
	if req.Operation == "apps-validate" {
		result, err := appResult(p, next, candidate, revision, durable)
		if err != nil {
			return Result{}, err
		}
		result.Apps.Preview = preview
		return result, nil
	}
	if !durable {
		return Result{}, ErrPermission
	}
	if change.Preview != preview {
		return Result{}, ErrConflict
	}
	// Validate may have taken long enough for an operator to edit an import
	// or revoke delegation outside this process. Bind admission to both.
	checkedPolicy, err := e.appPolicy()
	if err != nil {
		return Result{}, err
	}
	checkedBase, err := r.sourceJSON(ctx, checkedPolicy.MasterFile)
	if err != nil || appRevision(checkedPolicy, record.Current, checkedBase) != revision {
		return Result{}, ErrConflict
	}
	next.AppliedAt = time.Now().UTC().Format(time.RFC3339Nano)
	next.LastApplied = preview
	result, err := appResult(p, next, candidate, appRevision(p, next, base), true)
	if err != nil {
		return Result{}, err
	}
	var payload struct {
		Apps json.RawMessage `json:"apps"`
	}
	if json.Unmarshal(candidate, &payload) != nil || len(payload.Apps) == 0 {
		return Result{}, ErrValidation
	}
	record.Pending = &next
	if err = e.writeRecord(e.appFile(), record); err != nil {
		return Result{}, err
	}
	patchErr := r.patchApps(ctx, tag, payload.Apps)
	// A lost reply is not permission to send a second patch. Verify the whole
	// running config, including private sections, even after the client left.
	verify, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
	defer cancel()
	observed, _, err := r.activeJSON(verify)
	if err != nil {
		return Result{}, ErrUnavailable
	}
	got, err := canonicalConfigDigest(observed, nil)
	if err != nil {
		return Result{}, ErrUnavailable
	}
	switch {
	case matchesActive(candidate, got):
		record.Current = next
	case got == active:
		record.Pending = nil
		if e.writeRecord(e.appFile(), record) != nil {
			return Result{}, ErrUnavailable
		}
		if errors.Is(patchErr, ErrConflict) {
			return Result{}, ErrConflict
		}
		return Result{}, ErrUnavailable
	default:
		return Result{}, ErrConflict
	}
	record.Pending = nil
	if err = e.writeRecord(e.appFile(), record); err != nil {
		return Result{}, ErrUnavailable
	}
	return result, nil
}
