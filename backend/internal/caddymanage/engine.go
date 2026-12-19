package caddymanage

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
)

type Runner interface {
	Adapt(context.Context, string) ([]byte, error)
	Validate(context.Context, string) error
	Reload(context.Context, string) error
	Active(context.Context) ([]byte, error)
}
type Engine struct {
	registryRoot string
	stateRoot    string
	runner       Runner
	ownerUID     uint32
	workGID      int
}

func NewEngine(registryRoot, stateRoot string, runner Runner, workGID int) *Engine {
	return &Engine{registryRoot: registryRoot, stateRoot: stateRoot, runner: runner, ownerUID: 0, workGID: workGID}
}

type applyReceipt struct {
	Previous   string `json:"previous"`
	Validation string `json:"validation,omitempty"`
	Rollback   string `json:"rollback,omitempty"`
}
type currentState struct {
	Receipt        *applyReceipt     `json:"receipt,omitempty"`
	Listener       *EntranceListener `json:"listener,omitempty"`
	SourceDigest   string            `json:"sourceDigest"`
	RootRevisionID string            `json:"rootRevisionId"`
	Settings       Settings          `json:"settings"`
	Uncertain      bool              `json:"uncertain,omitempty"`
	ReleaseID      string            `json:"releaseId,omitempty"`
}
type rootRevision struct {
	ID           string
	SiteKey      string
	PolicyDigest string
	Source       []byte
	Settings     Settings
	Applied      bool
	ReleaseID    string
}
type validationPlan struct {
	receipt               *applyReceipt
	ID                    string
	SiteKey               string
	PolicyDigest          string
	SourceDigest          string
	BaseConfigDigest      string
	CandidateConfigDigest string
	CandidateDigest       string
	Settings              Settings
	CreatedAt             time.Time
	ReleaseID             string
}
type policy struct {
	origin        *acquiredEntrance
	entrance      *entrancePolicy
	before, after []byte
	Registration
	source         []byte
	base           []byte
	master         []byte
	masterTemplate []byte
	digest         string
}

func Digest(data []byte) string { sum := sha256.Sum256(data); return hex.EncodeToString(sum[:]) }

// Render substitutes only fixed directive strings into operator-owned slots.
// Preserve fragments are root trust data, never accepted from a draft.
func Render(reg Registration, settings Settings, template []byte) ([]byte, error) {
	return render(reg, settings, template, nil)
}

func render(reg Registration, settings Settings, template []byte, publicationPaths map[string]string) ([]byte, error) {
	settings, err := NormalizeSettings(settings)
	if err != nil {
		return nil, err
	}
	compression := ""
	switch settings.Compression {
	case "preserve":
		compression = reg.Preserve.Compression
	case "none":
	case "gzip":
		compression = "encode gzip\n"
	case "zstd":
		compression = "encode zstd\n"
	case "gzip_zstd":
		compression = "encode zstd gzip\n"
	}
	cache := reg.Preserve.CacheControl
	if settings.CacheControl == "no_store" {
		cache = "header Cache-Control \"no-store\"\n"
	}
	headers := reg.Preserve.SecurityHeaders
	if settings.SecurityHeaders == "baseline" {
		headers = reg.Preserve.SecurityHeaders + "\nheader {\n ?X-Content-Type-Options nosniff\n ?Referrer-Policy strict-origin-when-cross-origin\n}\n"
	}
	value := string(template)
	for _, slot := range []struct {
		token, choice, replacement string
		enabled                    bool
	}{
		{"__FUYAO_COMPRESSION__", settings.Compression, compression, reg.Capabilities.Compression},
		{"__FUYAO_CACHE_CONTROL__", settings.CacheControl, cache, reg.Capabilities.CacheControl},
		{"__FUYAO_SECURITY_HEADERS__", settings.SecurityHeaders, headers, reg.Capabilities.SecurityHeaders},
	} {
		count := strings.Count(value, slot.token)
		if count > 1 || (slot.enabled && count != 1) {
			return nil, ErrPermission
		}
		if !slot.enabled && slot.choice != "preserve" {
			return nil, ErrUnsupported
		}
		value = strings.ReplaceAll(value, slot.token, slot.replacement)
	}
	if reg.Publication != nil {
		for _, path := range reg.Publication.Paths {
			if strings.Count(value, path.Marker) != 1 {
				return nil, ErrPermission
			}
			replacement := path.Preserve
			if publicationPaths != nil {
				var ok bool
				replacement, ok = publicationPaths[path.Marker]
				if !ok {
					return nil, ErrPermission
				}
			}
			value = strings.Replace(value, path.Marker, replacement, 1)
		}
		if marker := reg.Publication.FallbackMarker; marker != "" {
			if marker != PublicationFallbackMarker || strings.Count(value, marker) != 1 {
				return nil, ErrPermission
			}
			replacement := ""
			if publicationPaths != nil {
				replacement = publicationPaths[marker]
			}
			value = strings.Replace(value, marker, replacement, 1)
		}
	}
	if strings.Contains(value, "__FUYAO_") {
		return nil, ErrPermission
	}
	return []byte(value), nil
}
func RenderMaster(template []byte, sourceFile string) ([]byte, error) {
	if strings.Count(string(template), SourceMarker) != 1 {
		return nil, ErrPermission
	}
	return []byte(strings.Replace(string(template), SourceMarker, strconv.Quote(sourceFile), 1)), nil
}

func (e *Engine) Run(ctx context.Context, request Request) (Result, error) {
	data, _ := json.Marshal(request)
	if _, err := DecodeRequest(bytes.NewReader(data)); err != nil {
		return Result{}, err
	}
	if uint32(os.Geteuid()) != e.ownerUID {
		return Result{}, ErrPermission
	}
	if err := e.ensureDir(e.stateRoot, 0710); err != nil {
		return Result{}, err
	}
	lock, err := e.lock(ctx)
	if err != nil {
		return Result{}, err
	}
	defer func() { _ = syscall.Flock(int(lock.Fd()), syscall.LOCK_UN); _ = lock.Close() }()
	if oneOf(request.Operation, "apps-read", "apps-validate", "apps-apply") {
		return e.runApps(ctx, request)
	}
	if oneOf(request.Operation, "entrance-adopt", "entrance-candidate") {
		if e.runner == nil {
			return Result{}, ErrUnavailable
		}
		return e.importEntrance(ctx, request)
	}
	if request.Operation == "entrance-options" {
		config, err := e.readEntrancePolicy()
		if err != nil {
			return Result{}, err
		}
		master, err := e.trustedFile(config.MasterFile)
		if err != nil {
			return Result{}, err
		}
		if _, err = e.trustedFile(config.SourceFile); err != nil {
			return Result{}, err
		}
		if _, err = liveMasterTemplate(master, config.SourceFile); err != nil {
			return Result{}, err
		}
		return Result{EntranceOptions: config.options()}, nil
	}
	p, err := e.loadPolicy(request.SiteKey)
	if err != nil {
		return Result{}, err
	}
	state, err := e.loadState(request.SiteKey)
	if err != nil {
		return Result{}, err
	}
	result := Result{Registered: true, Adopted: state != nil, SourceDigest: Digest(p.source), Capabilities: p.Capabilities}
	result.PublicationEnabled = p.Publication != nil
	result.StaticPackageEnabled = p.Publication != nil && p.Publication.AllowStaticPackage
	result.Settings, _ = NormalizeSettings(Settings{})
	if state != nil {
		result.AppliedListener = state.Listener
		if state.Receipt != nil {
			result.PreviousRootRevisionID = state.Receipt.Previous
			result.AppliedValidationID = state.Receipt.Validation
			result.RolledBackToID = state.Receipt.Rollback
		}
		result.Settings = state.Settings
		result.RootRevisionID = state.RootRevisionID
		result.RuntimeUncertain = state.Uncertain
		result.PublishedReleaseID = state.ReleaseID
		result.Drifted = state.SourceDigest != result.SourceDigest || state.Uncertain
	}
	if p.entrance != nil {
		result.PublicationEnabled = result.PublicationEnabled && state != nil && state.Settings.Entrance != nil && state.Settings.Entrance.Enabled
		result.StaticPackageEnabled = result.StaticPackageEnabled && result.PublicationEnabled
		result.EntranceOptions = p.entrance.options()
	}
	if request.Operation == "inspect" {
		if e.runner != nil && e.checkActive(ctx, p) != nil {
			result.RuntimeUncertain = true
			result.Drifted = true
		}
		if !result.Drifted && !result.RuntimeUncertain {
			result.OriginURL = entranceURL(result.Settings.Entrance, result.AppliedListener)
			result.OriginalSiteRestorable = result.PublicationEnabled && result.PublishedReleaseID != "" && e.originalSiteReadable(ctx, p)
		}
		return result, nil
	}
	if request.ExpectedDigest != result.SourceDigest {
		return Result{}, ErrConflict
	}
	if e.runner == nil {
		return Result{}, ErrUnavailable
	}
	if request.Operation == "original-snapshot" || request.OriginalDigest != "" {
		if state == nil || result.Drifted || state.ReleaseID != "" || !result.StaticPackageEnabled ||
			p.Publication.SiteID != request.SiteID || p.Publication.ExistingRouting || !e.originalSiteReadable(ctx, p) {
			return Result{}, ErrUnsupported
		}
		// File hiding and per-path authorization cannot be reproduced by the
		// platform preview's plain file server. Keep such roots on their source.
		tokens, err := sourceTokens(p.source)
		if err != nil {
			return Result{}, ErrValidation
		}
		for _, token := range tokens {
			if token.text == "hide" || token.text == "basic_auth" || token.text == "forward_auth" {
				return Result{}, ErrUnsupported
			}
		}
		for _, slot := range p.Publication.Paths {
			if slot.MediaRelative != "" {
				return Result{}, ErrUnsupported
			}
		}
		if err := e.checkActive(ctx, p); err != nil {
			return Result{}, err
		}
		if request.Operation == "original-snapshot" {
			identity, err := e.originalIdentity(ctx, p.StaticRoot)
			if err != nil {
				return Result{}, err
			}
			return Result{OriginalRoot: p.StaticRoot, OriginalDigest: identity}, nil
		}
	}
	switch request.Operation {
	case "adopt":
		if state != nil && !result.Drifted {
			if err := e.checkActive(ctx, p); err != nil {
				return Result{}, err
			}
			return result, nil
		}
		defaults, _ := NormalizeSettings(Settings{})
		if p.origin != nil {
			defaults.Entrance = &p.origin.Entrance
		}
		rendered, err := e.renderSite(p, defaults, "")
		if err != nil {
			return Result{}, err
		}
		if Digest(p.source) != p.InitialDigest || !bytes.Equal(rendered, p.source) {
			return Result{}, ErrConflict
		}
		if e.runner.Validate(ctx, p.MasterFile) != nil {
			return Result{}, ErrValidation
		}
		if err := e.checkActive(ctx, p); err != nil {
			return Result{}, err
		}
		revision := rootRevision{ID: newID(), SiteKey: request.SiteKey, PolicyDigest: p.digest, Source: p.source, Settings: defaults, Applied: true}
		if err := e.saveRevision(revision); err != nil {
			return Result{}, err
		}
		if err := e.saveState(request.SiteKey, currentState{SourceDigest: result.SourceDigest, RootRevisionID: revision.ID, Settings: defaults, Listener: p.listenerFor(defaults.Entrance)}); err != nil {
			return Result{}, err
		}
		result.Adopted = true
		result.Settings = defaults
		result.RootRevisionID = revision.ID
		result.Drifted = false
		result.RuntimeUncertain = false
		return result, nil
	case "validate":
		if state == nil || result.Drifted {
			return Result{}, ErrConflict
		}
		settings, err := NormalizeSettings(request.Settings)
		if err != nil {
			return Result{}, err
		}
		candidate, err := e.renderSite(p, settings, state.ReleaseID)
		if err != nil {
			return Result{}, err
		}
		plan, err := e.validate(ctx, p, request.SiteKey, candidate, settings)
		if err != nil {
			return Result{}, err
		}
		result.ValidationID = plan.ID
		result.CandidateDigest = plan.CandidateDigest
		result.Settings = settings
		return result, nil
	case "release", "release-original":
		if state == nil || result.Drifted || p.Publication == nil || p.Publication.SiteID != request.SiteID || (p.entrance != nil && (state.Settings.Entrance == nil || !state.Settings.Entrance.Enabled)) {
			return Result{}, ErrUnsupported
		}
		nextRelease := request.ReleaseID
		if request.Operation == "release-original" {
			if state.ReleaseID != request.ReleaseID || !e.originalSiteReadable(ctx, p) {
				return Result{}, ErrConflict
			}
			nextRelease = ""
		} else if err := e.sealPublication(ctx, p, request); err != nil {
			return Result{}, err
		}
		candidate, err := e.renderSite(p, state.Settings, nextRelease)
		if err != nil {
			return Result{}, err
		}
		plan, err := e.validate(ctx, p, request.SiteKey, candidate, state.Settings)
		if err != nil {
			return Result{}, err
		}
		if request.OriginalDigest != "" {
			digest, err := e.originalIdentity(ctx, p.StaticRoot)
			if err != nil || digest != request.OriginalDigest {
				return Result{}, ErrConflict
			}
		}
		plan.ReleaseID = nextRelease
		return e.apply(ctx, p, request.SiteKey, *state, plan, candidate)
	case "deploy":
		if state == nil || result.Drifted {
			return Result{}, ErrConflict
		}
		var plan validationPlan
		if err := e.readRecord(filepath.Join(e.stateRoot, "plans", request.ValidationID+".json"), &plan); err != nil {
			return Result{}, ErrConflict
		}
		if plan.SiteKey != request.SiteKey || plan.SourceDigest != result.SourceDigest || plan.PolicyDigest != p.digest || time.Since(plan.CreatedAt) > 30*time.Minute || time.Since(plan.CreatedAt) < 0 {
			return Result{}, ErrConflict
		}
		candidate, err := e.trustedFile(filepath.Join(e.stateRoot, "work", plan.ID, "site.caddy"))
		if err != nil {
			return Result{}, ErrConflict
		}
		if p.entrance != nil && p.origin == nil {
			_, body, _, err := entranceBlock(candidate, p.SiteKey)
			if err != nil {
				return Result{}, err
			}
			candidate = body
		}
		if Digest(candidate) != plan.CandidateDigest {
			return Result{}, ErrConflict
		}
		plan.receipt = &applyReceipt{Previous: state.RootRevisionID, Validation: request.ValidationID}
		return e.apply(ctx, p, request.SiteKey, *state, plan, candidate)
	case "rollback", "restore":
		if state == nil {
			return Result{}, ErrConflict
		}
		var revision rootRevision
		if err := e.readRecord(filepath.Join(e.stateRoot, "revisions", request.RevisionID+".json"), &revision); err != nil {
			return Result{}, ErrConflict
		}
		if revision.SiteKey != request.SiteKey || !revision.Applied {
			return Result{}, ErrConflict
		}
		// The immutable site template must reproduce the old bytes. A root
		// operator registering an unrelated host may change the master template
		// without invalidating a safe, byte-identical single-site rollback.
		original, err := e.renderSite(p, revision.Settings, revision.ReleaseID)
		if err != nil || !bytes.Equal(original, revision.Source) {
			return Result{}, ErrConflict
		}
		targetRelease := state.ReleaseID
		if request.Operation == "restore" {
			targetRelease = revision.ReleaseID
		}
		candidate, err := e.renderSite(p, revision.Settings, targetRelease)
		if err != nil {
			return Result{}, err
		}
		plan, err := e.validate(ctx, p, request.SiteKey, candidate, revision.Settings)
		if err != nil {
			return Result{}, err
		}
		plan.ReleaseID = targetRelease
		if request.Operation == "rollback" {
			plan.receipt = &applyReceipt{Previous: state.RootRevisionID, Rollback: request.RevisionID}
		}
		return e.apply(ctx, p, request.SiteKey, *state, plan, candidate)
	}
	return Result{}, ErrInvalidRequest
}

func (e *Engine) loadPolicy(key string) (policy, error) {
	if kind := ManagedSiteKind(key); kind != "" {
		return e.managedPolicy(key, kind)
	}
	var p policy
	raw, err := e.trustedFile(filepath.Join(e.registryRoot, key+".json"))
	if os.IsNotExist(err) {
		return p, ErrNotRegistered
	}
	if err != nil {
		return p, err
	}
	if strictJSON(raw, &p.Registration) != nil || p.SiteKey != key || !oneOf(p.Kind, "static", publicPageRegistration) || !digestPattern.MatchString(p.InitialDigest) {
		return p, ErrUnsupported
	}
	if p.Kind == publicPageRegistration && (p.StaticRoot != caddyconfig.PublicPageRoot || p.Publication != nil || p.Capabilities != (Capabilities{Compression: true})) {
		return p, ErrUnsupported
	}
	if !filepath.IsAbs(p.StaticRoot) {
		return p, ErrUnsupported
	}
	info, err := os.Stat(p.StaticRoot)
	if err != nil || !info.IsDir() {
		return p, ErrUnsupported
	}
	if p.SourceFile == p.MasterFile || filepath.Ext(p.SourceFile) != ".caddy" {
		return p, ErrPermission
	}
	if p.source, err = e.trustedFile(p.SourceFile); err != nil {
		return p, err
	}
	if p.base, err = e.trustedFile(p.BaseTemplate); err != nil {
		return p, err
	}
	if p.master, err = e.trustedFile(p.MasterFile); err != nil {
		return p, err
	}
	if p.masterTemplate, err = e.trustedFile(p.MasterTemplate); err != nil {
		return p, err
	}
	if _, err := RenderMaster(p.masterTemplate, p.SourceFile); err != nil {
		return p, err
	}
	p.masterTemplate, err = liveMasterTemplate(p.master, p.SourceFile)
	if err != nil {
		return p, err
	}
	if err := validatePublication(p.Publication); err != nil {
		return p, err
	}
	encoded, _ := json.Marshal(p.Registration)
	p.digest = Digest(append(append(encoded, p.base...), p.masterTemplate...))
	return p, nil
}

func (e *Engine) validate(ctx context.Context, p policy, key string, candidate []byte, settings Settings) (validationPlan, error) {
	plan := validationPlan{ID: newID(), SiteKey: key, PolicyDigest: p.digest, SourceDigest: Digest(p.source), CandidateDigest: Digest(candidate), Settings: settings, CreatedAt: time.Now().UTC()}
	if state, err := e.loadState(key); err != nil {
		return plan, err
	} else if state != nil {
		plan.ReleaseID = state.ReleaseID
	}
	before, err := e.runner.Adapt(ctx, p.MasterFile)
	if err != nil {
		return plan, ErrValidation
	}
	if err := entranceConflict(before, p, settings.Entrance); err != nil {
		return plan, err
	}
	plan.BaseConfigDigest, err = canonicalConfigDigest(before, nil)
	if err != nil {
		return plan, ErrValidation
	}
	active, err := e.runner.Active(ctx)
	if err != nil {
		return plan, ErrUnavailable
	}
	activeDigest, err := canonicalConfigDigest(active, nil)
	if err != nil || activeDigest != plan.BaseConfigDigest {
		return plan, ErrConflict
	}
	work := filepath.Join(e.stateRoot, "work", plan.ID)
	if err := e.ensureDir(work, 0750); err != nil {
		return plan, err
	}
	source := filepath.Join(work, "site.caddy")
	master := filepath.Join(work, "master.caddy")
	if err := e.writeFile(source, p.fileContent(candidate), 0640); err != nil {
		return plan, err
	}
	masterData, err := RenderMaster(p.masterTemplate, source)
	if err != nil {
		return plan, err
	}
	if err := e.writeFile(master, masterData, 0640); err != nil {
		return plan, err
	}
	if e.runner.Validate(ctx, master) != nil {
		return plan, ErrValidation
	}
	adapted, err := e.runner.Adapt(ctx, master)
	if err != nil {
		return plan, ErrValidation
	}
	plan.CandidateConfigDigest, err = canonicalConfigDigest(adapted, map[string]string{master: p.MasterFile, source: p.SourceFile})
	if err != nil {
		return plan, ErrValidation
	}
	if err := e.writeRecord(filepath.Join(e.stateRoot, "plans", plan.ID+".json"), plan); err != nil {
		return plan, err
	}
	return plan, nil
}

func (e *Engine) apply(ctx context.Context, p policy, key string, old currentState, plan validationPlan, candidate []byte) (Result, error) {
	live, err := e.runner.Adapt(ctx, p.MasterFile)
	if err != nil {
		return Result{}, ErrValidation
	}
	digest, err := canonicalConfigDigest(live, nil)
	if err != nil || digest != plan.BaseConfigDigest {
		return Result{}, ErrConflict
	}
	active, err := e.runner.Active(ctx)
	if err != nil {
		return Result{}, ErrUnavailable
	}
	activeDigest, err := canonicalConfigDigest(active, nil)
	if err != nil || activeDigest != plan.BaseConfigDigest {
		return Result{}, ErrConflict
	}
	current, err := e.trustedFile(p.SourceFile)
	if err != nil || !bytes.Equal(current, p.fileContent(p.source)) || Digest(p.source) != plan.SourceDigest {
		return Result{}, ErrConflict
	}
	revision := rootRevision{ID: newID(), SiteKey: key, PolicyDigest: p.digest, Source: candidate, Settings: plan.Settings, ReleaseID: plan.ReleaseID}
	if err := e.saveRevision(revision); err != nil {
		return Result{}, err
	}
	restore := func() {
		recovery, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
		defer cancel()
		if e.replaceSource(p.SourceFile, current) != nil || e.runner.Validate(recovery, p.MasterFile) != nil || e.runner.Reload(recovery, p.MasterFile) != nil || e.checkActive(recovery, p) != nil {
			old.Uncertain = true
		}
		_ = e.saveState(key, old)
	}
	if err := e.replaceSource(p.SourceFile, p.fileContent(candidate)); err != nil {
		restore()
		return Result{}, err
	}
	if e.runner.Validate(ctx, p.MasterFile) != nil {
		restore()
		return Result{}, ErrValidation
	}
	adapted, err := e.runner.Adapt(ctx, p.MasterFile)
	if err != nil {
		restore()
		return Result{}, ErrValidation
	}
	digest, err = canonicalConfigDigest(adapted, nil)
	if err != nil || digest != plan.CandidateConfigDigest {
		restore()
		return Result{}, ErrConflict
	}
	if e.runner.Reload(ctx, p.MasterFile) != nil {
		restore()
		return Result{}, ErrUnavailable
	}
	active, err = e.runner.Active(ctx)
	if err != nil {
		restore()
		return Result{}, ErrUnavailable
	}
	activeDigest, err = canonicalConfigDigest(active, nil)
	if err != nil || activeDigest != plan.CandidateConfigDigest {
		restore()
		return Result{}, ErrConflict
	}
	revision.Applied = true
	if err := e.saveRevision(revision); err != nil {
		restore()
		return Result{}, err
	}
	state := currentState{Receipt: plan.receipt, SourceDigest: Digest(candidate), RootRevisionID: revision.ID, Settings: plan.Settings, ReleaseID: plan.ReleaseID, Listener: p.listenerFor(plan.Settings.Entrance)}
	if err := e.saveState(key, state); err != nil {
		restore()
		return Result{}, err
	}
	return Result{Registered: true, Adopted: true, SourceDigest: state.SourceDigest, CandidateDigest: plan.CandidateDigest, RootRevisionID: revision.ID, Settings: plan.Settings, Capabilities: p.Capabilities, PublicationEnabled: p.Publication != nil, PublishedReleaseID: state.ReleaseID}, nil
}

func liveMasterTemplate(master []byte, source string) ([]byte, error) {
	tokens, err := sourceTokens(master)
	if err != nil {
		return nil, ErrConflict
	}
	count, start, end, depth := 0, 0, 0, 0
	for index, token := range tokens {
		if token.text == "{" {
			depth++
			continue
		}
		if token.text == "}" {
			depth--
			if depth < 0 {
				return nil, ErrConflict
			}
			continue
		}
		if depth != 0 || token.text != "import" || index+1 >= len(tokens) || tokens[index+1].text != source {
			continue
		}
		lineStart := bytes.LastIndexByte(master[:token.start], '\n') + 1
		lineEnd := tokens[index+1].end
		if strings.TrimSpace(string(master[lineStart:lineEnd])) != "import "+strconv.Quote(source) || (index+2 < len(tokens) && tokens[index+2].text != "\n") {
			return nil, ErrConflict
		}
		start, end = tokens[index+1].start, tokens[index+1].end
		count++
	}
	if count != 1 || depth != 0 {
		return nil, ErrConflict
	}
	return bytes.Join([][]byte{master[:start], []byte(SourceMarker), master[end:]}, nil), nil
}

func (e *Engine) checkActive(ctx context.Context, p policy) error {
	desired, err := e.runner.Adapt(ctx, p.MasterFile)
	if err != nil {
		return ErrUnavailable
	}
	active, err := e.runner.Active(ctx)
	if err != nil {
		return ErrUnavailable
	}
	a, err := canonicalConfigDigest(desired, nil)
	if err != nil {
		return ErrValidation
	}
	b, err := canonicalConfigDigest(active, nil)
	if err != nil || a != b {
		return ErrConflict
	}
	return nil
}

// Caddy automatically hides parsed Caddyfile filenames. Validation uses two
// private temporary filenames, so normalize only those exact hide entries;
// never globally replace arbitrary strings or compare a standalone site.
func canonicalConfigDigest(data []byte, names map[string]string) (string, error) {
	encoded, err := canonicalConfig(data, names)
	if err != nil {
		return "", err
	}
	return Digest(encoded), nil
}
func canonicalConfig(data []byte, names map[string]string) ([]byte, error) {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	var value any
	if decoder.Decode(&value) != nil {
		return nil, ErrValidation
	}
	var trailing any
	if decoder.Decode(&trailing) != io.EOF {
		return nil, ErrValidation
	}
	var walk func(any)
	walk = func(value any) {
		switch node := value.(type) {
		case map[string]any:
			if node["handler"] == "file_server" {
				if hide, ok := node["hide"].([]any); ok {
					filtered := make([]any, 0, len(hide))
					for _, entry := range hide {
						if name, ok := entry.(string); ok {
							if replacement, exists := names[name]; exists {
								if replacement == "" {
									continue
								}
								entry = replacement
							}
						}
						filtered = append(filtered, entry)
					}
					node["hide"] = filtered
					// Caddy sorts source filenames before adding automatic hides.
					// Temporary filenames can reverse that order or collapse to
					// one old filename. Hide rules are an OR set, not a route list;
					// preserve every distinct pattern while canonicalizing it.
					stringsOnly := true
					patterns := make([]string, 0, len(filtered))
					for _, entry := range filtered {
						text, ok := entry.(string)
						if !ok {
							stringsOnly = false
							break
						}
						patterns = append(patterns, text)
					}
					if stringsOnly {
						sort.Strings(patterns)
						unique := make([]any, 0, len(patterns))
						for i, pattern := range patterns {
							if i == 0 || patterns[i-1] != pattern {
								unique = append(unique, pattern)
							}
						}
						node["hide"] = unique
					}
				}
			}
			for _, child := range node {
				walk(child)
			}
		case []any:
			for _, child := range node {
				walk(child)
			}
		}
	}
	walk(value)
	encoded, err := json.Marshal(value)
	if err != nil {
		return nil, ErrValidation
	}
	return encoded, nil
}
func newID() string {
	var value [16]byte
	if _, err := rand.Read(value[:]); err != nil {
		panic("random source unavailable")
	}
	return hex.EncodeToString(value[:])
}
