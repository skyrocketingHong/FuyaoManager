package platformupdate

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const decorationRepository = "skyrocketingHong/FuyaoDecorations"

var decorationDigest = regexp.MustCompile(`^sha256:[a-f0-9]{64}$`)

// Only stable GitHub browser releases are installable. Neither the repository
// nor the download URL, package name or digest is supplied by the browser.
func (m *Manager) decorationAsset(ctx context.Context, expected string) (string, githubAsset, error) {
	path := "/releases/latest"
	if expected != "" {
		if !validDecorationVersion(expected) {
			return "", githubAsset{}, errors.New("invalid decoration version")
		}
		path = "/releases/tags/v" + expected
	}
	var release githubRelease
	if err := m.decorationSource.get(ctx, path, &release); err != nil {
		return "", githubAsset{}, err
	}
	version := strings.TrimPrefix(release.Tag, "v")
	base := "https://github.com/" + decorationRepository + "/releases/"
	if release.Draft || release.Prerelease || !validDecorationVersion(version) || release.Tag != "v"+version ||
		(expected != "" && version != expected) || release.URL != base+"tag/"+release.Tag {
		return "", githubAsset{}, errors.New("invalid stable decoration release")
	}
	name := "fuyao-decorations-browser-" + version + ".tgz"
	var found githubAsset
	for _, asset := range release.Assets {
		if asset.Name != name {
			continue
		}
		if found.Name != "" || asset.URL != base+"download/"+release.Tag+"/"+name ||
			!decorationDigest.MatchString(asset.Digest) || asset.Size <= 0 || asset.Size > 32<<20 {
			return "", githubAsset{}, errors.New("invalid decoration browser asset")
		}
		found = asset
	}
	if found.Name == "" {
		return "", githubAsset{}, errors.New("no verified decoration browser archive")
	}
	return version, found, nil
}

// Check through the same read-only service that serves the browser. A different
// service directory or a missing route must never be reported as a successful switch.
func (m *Manager) checkServedDecoration(ctx context.Context, version string) error {
	url := strings.TrimSuffix(m.cfg.HealthURL, "/api/v1/version") + "/decorations/"
	get := func(path string, limit int64) ([]byte, error) {
		req, err := http.NewRequestWithContext(ctx, "GET", url+path, nil)
		if err != nil {
			return nil, err
		}
		res, err := m.decorationHTTP.Do(req)
		if err != nil {
			return nil, errors.New("decoration service is unavailable")
		}
		defer res.Body.Close()
		if version == "" && res.StatusCode == http.StatusNotFound {
			return nil, nil
		}
		if res.StatusCode != http.StatusOK {
			return nil, errors.New("decoration resource is not served")
		}
		data, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
		if err != nil || int64(len(data)) > limit {
			return nil, errors.New("invalid decoration resource response")
		}
		return data, nil
	}
	raw, err := get("current.json", 1024)
	if err != nil {
		return err
	}
	if version == "" && raw == nil {
		return nil
	}
	if active, err := decodeDecorationPointer(raw); err != nil || active != version {
		return errors.New("served decoration pointer does not match the active version")
	}
	for _, name := range []string{"index.js", "runtime/index.js", "style.css"} {
		resource := "versions/" + version + "/" + name
		body, err := get(resource, 16<<20)
		if err != nil {
			return err
		}
		local, err := os.ReadFile(filepath.Join(m.decorationsDir(), resource))
		if err != nil || digestOf(local) != digestOf(body) {
			return errors.New("served decoration code differs from the verified release")
		}
	}
	return nil
}

func (m *Manager) checkDecorations(ctx context.Context) error {
	if !m.op.TryLock() {
		return errors.New("another update operation is in progress")
	}
	defer m.op.Unlock()
	active, err := m.currentDecoration()
	if err != nil {
		return err
	}
	m.mu.Lock()
	m.checking = true
	task := m.state.Task
	m.mu.Unlock()
	defer func() { m.mu.Lock(); m.checking = false; m.mu.Unlock() }()
	if _, err := m.inspectDecoration(active); err != nil {
		return err
	}
	if err := m.checkServedDecoration(ctx, active); err != nil {
		return err
	}
	if task != nil && task.Component == "decorations" && task.Status == "recovery_required" {
		switch active {
		case task.Version:
			digest, err := m.inspectDecoration(task.Previous)
			if err != nil {
				return err
			}
			m.completeDecoration(active, task.Previous, digest)
		case task.Previous:
			m.finish("rolled_back", errors.New("previous decoration verified after recovery"))
		default:
			return errors.New("restore the previous or selected decoration before checking again")
		}
	}
	latest, asset, err := m.decorationAsset(ctx, "")
	m.mu.Lock()
	defer m.mu.Unlock()
	state := &m.state.Decorations
	if state.Current != active {
		*state = DecorationState{Current: active}
		m.state.DecorationPreviousDigest = ""
	}
	state.Latest, state.CheckedAt = latest, now()
	m.state.DecorationDigest = asset.Digest
	if saveErr := m.saveLocked(); saveErr != nil {
		return saveErr
	}
	return err
}

// Caller holds both manager locks. Version equality is rechecked against the
// actual pointer again immediately before its atomic replacement.
func (m *Manager) admitDecorations(a Action) error {
	state := m.state.Decorations
	current, err := m.currentDecoration()
	if err != nil || m.state.Pinned || state.Current != current || current != a.CurrentVersion || current == a.Version {
		return errors.New("decoration version is pinned, unavailable or changed; check again")
	}
	if a.Action == "rollback-decorations" {
		if !state.CanRollback || state.Previous != a.Version {
			return errors.New("no matching previous decoration release")
		}
	} else if !validDecorationVersion(a.Version) || state.Latest != a.Version || !decorationDigest.MatchString(m.state.DecorationDigest) ||
		(current != "" && !newerProductVersion(a.Version, current)) {
		return errors.New("check the latest decoration release before updating")
	}
	previous := m.state.Task
	m.state.Task = &Task{ID: strconv.FormatInt(time.Now().UnixNano(), 10), Component: "decorations", Status: "running", Phase: "accepted",
		Previous: current, Version: a.Version, StartedAt: now()}
	m.state.LastError = ""
	m.logLocked("Accepted " + a.Action + " " + current + " -> " + a.Version)
	if err := m.saveLocked(); err != nil {
		m.state.Task = previous
		return err
	}
	return nil
}

func (m *Manager) stageDecoration(ctx context.Context, target, digest string) error {
	_, asset, err := m.decorationAsset(ctx, target)
	if err != nil {
		return err
	}
	if asset.Digest != digest {
		return errors.New("checked decoration release changed")
	}
	work, err := os.MkdirTemp(filepath.Join(m.cfg.Root, "update"), "decoration-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(work)
	archive := filepath.Join(work, "browser.tgz")
	if err := m.decorationSource.downloadAsset(ctx, "v"+target, asset.Name, asset, archive); err != nil {
		return err
	}
	return m.installDecoration(archive, target)
}

func (m *Manager) completeDecoration(target, previous, previousDigest string) {
	m.mu.Lock()
	state := &m.state.Decorations
	state.Current, state.Previous, state.CanRollback = target, previous, true
	m.state.DecorationPreviousDigest = previousDigest
	m.state.LastError = ""
	m.state.Task.Error = ""
	m.mu.Unlock()
	m.finish("succeeded", nil)
}

func (m *Manager) deployDecorations(a Action, digest, previousDigest string) {
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
	defer cancel()
	before, target := a.CurrentVersion, a.Version
	beforeDigest, err := m.inspectDecoration(before)
	if err == nil && a.Action == "update-decorations" {
		if err = m.checkServedDecoration(ctx, before); err == nil {
			err = m.phase("downloading", "")
		}
		if err == nil {
			err = m.stageDecoration(ctx, target, digest)
		}
	}
	if err != nil {
		m.finish("failed", err)
		return
	}
	targetDigest, err := m.inspectDecoration(target)
	if err != nil || (a.Action == "rollback-decorations" && targetDigest != previousDigest) {
		m.finish("failed", errors.New("decoration target is incomplete or changed"))
		return
	}
	if err = m.phase("switching", target); err != nil {
		m.finish("failed", err)
		return
	}
	if err = m.switchDecoration(before, target); err == nil {
		if err = m.checkServedDecoration(ctx, target); err == nil {
			m.completeDecoration(target, before, beforeDigest)
			return
		}
	}
	current, readErr := m.currentDecoration()
	if readErr == nil && current == before {
		m.finish("failed", err)
		return
	}
	if readErr == nil && current == target {
		if original, verifyErr := m.inspectDecoration(before); verifyErr == nil && original == beforeDigest &&
			m.switchDecoration(target, before) == nil && m.checkServedDecoration(context.Background(), before) == nil {
			m.finish("rolled_back", errors.New("decoration activation failed; previous version verified"))
			return
		}
	}
	m.finish("recovery_required", errors.New("verify the decoration directory and serving configuration before checking again"))
}
