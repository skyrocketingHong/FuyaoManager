package platformupdate

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/buildinfo"
)

// Manager retains robot-platform's separate supervisor and asynchronous task
// admission. systemd releases replace its Docker slots; PostgreSQL and site
// publications remain outside both application slots.
type Manager struct {
	cfg         Config
	mu          sync.Mutex
	op          sync.Mutex
	state       diskState
	checking    bool
	versions    []Version
	run         func(context.Context, string, ...string) error
	health      func(context.Context, string) error
	restartSelf func()
	// github returns the client for the configured repository; tests replace
	// it to keep catalog checks off the network.
	github           func() *githubClient
	decorationSource *githubClient
	decorationHTTP   *http.Client
}

func (m *Manager) SetRestart(restart func()) { m.restartSelf = restart }

func New(cfg Config) (*Manager, error) {
	if err := cfg.Validate(); err != nil {
		return nil, err
	}
	resolved, err := filepath.EvalSymlinks(cfg.Root)
	if err != nil {
		return nil, err
	}
	cfg.Root = resolved
	if err := os.MkdirAll(filepath.Join(cfg.Root, "update"), 0700); err != nil {
		return nil, err
	}
	m := &Manager{cfg: cfg, state: diskState{Channel: "main", Logs: []string{}}, versions: []Version{}, run: runCommand}
	m.health = m.waitHealthy
	if cfg.Decorations {
		m.decorationSource = newGitHub(decorationRepository, "")
		m.decorationHTTP = &http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	}
	m.github = func() *githubClient {
		// The stored token is read each time so a saved token applies at once.
		raw, _ := os.ReadFile(filepath.Join(cfg.Root, "update", "github-token"))
		return newGitHub(cfg.Repository, strings.TrimSpace(string(raw)))
	}
	raw, err := os.ReadFile(m.statePath())
	if err == nil {
		if err = json.Unmarshal(raw, &m.state); err != nil {
			return nil, err
		}
	} else if !os.IsNotExist(err) {
		return nil, err
	}
	if m.state.Channel != "main" && m.state.Channel != "dev" {
		return nil, errors.New("invalid persisted channel")
	}
	// The last catalog survives a restart; a check replaces it.
	m.versions = append([]Version{}, m.state.Versions...)
	if m.state.Task != nil {
		m.state.Task.Previous = m.state.TaskPrevious
		m.state.Task.Candidate = m.state.TaskCandidate
	}
	if err := m.recover(); err != nil {
		return nil, err
	}
	return m, nil
}

func (m *Manager) statePath() string { return filepath.Join(m.cfg.Root, "update", "state.json") }
func (m *Manager) saveLocked() error {
	if m.state.Task != nil {
		m.state.TaskPrevious = m.state.Task.Previous
		m.state.TaskCandidate = m.state.Task.Candidate
	}
	return atomicJSON(m.statePath(), m.state)
}
func (m *Manager) logLocked(message string) {
	m.state.Logs = append(m.state.Logs, now()+" "+message)
	if len(m.state.Logs) > 200 {
		m.state.Logs = m.state.Logs[len(m.state.Logs)-200:]
	}
}

func (m *Manager) currentPath() (string, error) {
	return filepath.EvalSymlinks(filepath.Join(m.cfg.Root, "current"))
}
func (m *Manager) releasePath(p string) bool {
	base := filepath.Join(m.cfg.Root, "releases")
	rel, err := filepath.Rel(base, p)
	if err != nil || rel == "." || strings.Contains(rel, string(filepath.Separator)) || rel == ".." {
		return false
	}
	info, err := os.Lstat(p)
	return err == nil && info.IsDir() && info.Mode()&os.ModeSymlink == 0
}

func (m *Manager) Info() Status {
	m.mu.Lock()
	defer m.mu.Unlock()
	s := Status{Enabled: true, Repository: m.cfg.Repository, Channel: m.state.Channel, Auto: m.state.Auto, Pinned: m.state.Pinned, Checking: m.checking, ManagerCommit: buildinfo.Commit, ManagerVersion: buildinfo.Version, ManagerBuildNumber: buildinfo.BuildNumber, Versions: append([]Version{}, m.versions...), Logs: append([]string{}, m.state.Logs...), LastCheck: m.state.LastCheck, LastError: m.state.LastError}
	if m.state.Task != nil {
		task := *m.state.Task
		s.Task = &task
		s.Updating = task.Status == "running"
	}
	currentSchema := 0
	if p, err := m.currentPath(); err == nil {
		if manifest, err := readManifest(p); err == nil {
			s.Current = manifest.Version
			currentSchema = manifest.DatabaseSchema
		}
	}
	if manifest, err := readManifest(m.state.Previous); err == nil && currentSchema > 0 && manifest.DatabaseSchema == currentSchema {
		v := manifest.Version
		s.Previous = &v
	}
	if info, err := os.Stat(filepath.Join(m.cfg.Root, "update", "github-token")); err == nil {
		s.TokenSet = info.Size() > 0
	}
	if m.caddyManaged() {
		caddy := m.state.Caddy
		s.Caddy = &caddy
	}
	s.Frontend = m.frontendStateLocked()
	if m.cfg.Decorations {
		if active, err := m.currentDecoration(); err == nil {
			state := m.state.Decorations
			if state.Current != active {
				state.Current, state.Previous, state.CanRollback = active, "", false
			}
			s.Decorations = &state
		}
	}
	return s
}

const (
	actionUpdateFrontend   = "update-frontend"
	actionRollbackFrontend = "rollback-frontend"
)

func (m *Manager) consoleDir() string      { return filepath.Join(m.cfg.Root, "ui") }
func (m *Manager) consoleCurrent() string  { return filepath.Join(m.consoleDir(), "current") }
func (m *Manager) consolePrevious() string { return filepath.Join(m.consoleDir(), "previous") }

// releaseOfConsoleLink maps a console pointer to the release whose
// frontend/dist it serves; false when the link is missing or leaves the
// managed releases.
func (m *Manager) releaseOfConsoleLink(link string) (string, bool) {
	target, err := filepath.EvalSymlinks(link)
	if err != nil || filepath.Base(target) != "dist" || filepath.Base(filepath.Dir(target)) != "frontend" {
		return "", false
	}
	release := filepath.Dir(filepath.Dir(target))
	return release, m.releasePath(release)
}

// frontendStateLocked reports the console release behind the updater's own
// pointer; nil when the installation has none and the console follows the
// service release.
func (m *Manager) frontendStateLocked() *ComponentState {
	current, ok := m.releaseOfConsoleLink(m.consoleCurrent())
	if !ok {
		return nil
	}
	manifest, err := readManifest(current)
	if err != nil {
		return nil
	}
	state := &ComponentState{Current: manifest.Version, Managed: true}
	if previous, ok := m.releaseOfConsoleLink(m.consolePrevious()); ok && previous != current {
		if old, err := readManifest(previous); err == nil {
			state.Previous = &old.Version
		}
	}
	return state
}

// stagedRelease finds the verified release directory of a version that was
// downloaded earlier, whatever name the directory carries.
func (m *Manager) stagedRelease(v Version) (string, bool) {
	entries, err := os.ReadDir(filepath.Join(m.cfg.Root, "releases"))
	if err != nil {
		return "", false
	}
	for _, entry := range entries {
		dir := filepath.Join(m.cfg.Root, "releases", entry.Name())
		if !m.releasePath(dir) {
			continue
		}
		if manifest, err := readManifest(dir); err == nil && manifest.Commit == v.Commit &&
			manifest.RunID == v.RunID && manifest.Attempt == v.Attempt {
			return dir, true
		}
	}
	return "", false
}

func (m *Manager) Check(ctx context.Context) error {
	if !m.op.TryLock() {
		return errors.New("another update operation is in progress")
	}
	defer m.op.Unlock()
	m.mu.Lock()
	m.checking = true
	branch := m.state.Channel
	m.mu.Unlock()
	versions, err := m.github().versions(ctx, branch)
	m.mu.Lock()
	defer m.mu.Unlock()
	m.checking = false
	m.state.LastCheck = now()
	if err != nil {
		m.state.LastError = err.Error()
	} else {
		m.versions = versions
		m.state.Versions = versions
		m.state.LastError = ""
	}
	if saveErr := m.saveLocked(); saveErr != nil {
		return saveErr
	}
	return err
}

func (m *Manager) Action(ctx context.Context, action Action) error {
	if action.Action == "check-decorations" {
		return m.checkDecorations(ctx)
	}
	if action.Action == "check-caddy" {
		return m.checkCaddy(ctx)
	}
	if action.Action == "check" {
		return m.Check(ctx)
	}
	if !m.op.TryLock() {
		return errors.New("another update operation is in progress")
	}
	unlock := true
	defer func() {
		if unlock {
			m.op.Unlock()
		}
	}()
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.state.Task != nil && (m.state.Task.Status == "running" || m.state.Task.Status == "recovery_required") && action.Action != "pin" {
		return errors.New("update recovery requires operator attention")
	}
	switch action.Action {
	case "channel":
		if action.Channel != "main" && action.Channel != "dev" {
			return errors.New("invalid channel")
		}
		m.state.Channel = action.Channel
		m.versions = []Version{}
		m.state.Versions = nil
		m.state.LastCheck = ""
		m.state.LastError = ""
	case "auto", "pin":
		if action.On == nil {
			return errors.New("a boolean setting is required")
		}
		if action.Action == "auto" {
			m.state.Auto = *action.On
		} else {
			m.state.Pinned = *action.On
		}
	case "token":
		if action.Token == nil || len(*action.Token) > 512 || strings.ContainsAny(*action.Token, "\r\n\x00") {
			return errors.New("invalid GitHub token")
		}
		if err := atomicJSONToken(filepath.Join(m.cfg.Root, "update", "github-token"), strings.TrimSpace(*action.Token)); err != nil {
			return err
		}
		m.versions = []Version{}
		m.state.Versions = nil
		m.state.LastCheck = ""
	case "update-decorations", "rollback-decorations":
		if err := m.admitDecorations(action); err != nil {
			return err
		}
		unlock = false
		digest := m.state.DecorationDigest
		previousDigest := m.state.DecorationPreviousDigest
		go func() { defer m.op.Unlock(); m.deployDecorations(action, digest, previousDigest) }()
		return nil
	case "update-caddy":
		if err := m.admitCaddy(action); err != nil {
			return err
		}
		unlock = false
		digest := m.state.CaddyDigest
		go func() { defer m.op.Unlock(); m.deployCaddy(action.CurrentVersion, action.Version, digest) }()
		return nil
	case actionUpdateFrontend, actionRollbackFrontend:
		if m.state.Pinned {
			return errors.New("version is pinned")
		}
		active := m.frontendStateLocked()
		if active == nil {
			return errors.New("the console pointer is not configured: update the application once and serve the console from ui/current")
		}
		var selected Version
		if action.Action == actionRollbackFrontend {
			if active.Previous == nil {
				return errors.New("no previous console release")
			}
			selected = *active.Previous
		} else {
			if len(m.versions) == 0 {
				return errors.New("check updates before selecting a release")
			}
			selected = m.versions[0]
			// Older consoles send only the action. When a build was confirmed,
			// check its identity under the same lock that admits the switch.
			if (action.RunID != 0 || action.Commit != "") && (action.RunID != selected.RunID || action.Commit != selected.Commit) {
				return errors.New("the checked console build changed")
			}
			_, validCandidate := productVersion(selected.Version)
			_, validCurrent := productVersion(active.Current.Version)
			if !validCandidate || !validCurrent || compareProductVersions(selected.Version, active.Current.Version) < 0 {
				return errors.New("no newer console version is available")
			}
		}
		if selected.Commit == active.Current.Commit {
			return errors.New("selected commit is already active")
		}
		previous, _ := m.releaseOfConsoleLink(m.consoleCurrent())
		task := &Task{ID: fmt.Sprintf("%d", time.Now().UnixNano()), Status: "running", Phase: "accepted", Component: "frontend", Commit: selected.Commit, Version: selected.Version, BuildNumber: selected.BuildNumber, Previous: previous, StartedAt: now()}
		m.state.Task = task
		m.state.LastError = ""
		m.logLocked("Accepted " + action.Action + " " + selected.Commit)
		if err := m.saveLocked(); err != nil {
			m.state.Task = nil
			return err
		}
		unlock = false
		go func() { defer m.op.Unlock(); m.deployFrontend(selected, action.Action == actionRollbackFrontend) }()
		return nil
	case "update", "deploy", "rollback":
		if m.state.Pinned {
			return errors.New("version is pinned")
		}
		var selected Version
		selectedSchema := 0
		if action.Action == "rollback" {
			manifest, err := readManifest(m.state.Previous)
			if err != nil || !m.releasePath(m.state.Previous) {
				return errors.New("no verified previous release")
			}
			selected = manifest.Version
			selectedSchema = manifest.DatabaseSchema
		} else {
			for _, v := range m.versions {
				if action.Action == "update" || (v.RunID == action.RunID && v.Commit == action.Commit) {
					selected = v
					break
				}
			}
			if selected.Commit == "" {
				return errors.New("check updates before selecting a release")
			}
		}
		previous, err := m.currentPath()
		if err != nil || !m.releasePath(previous) {
			return errors.New("current release is outside the managed installation")
		}
		current, err := readManifest(previous)
		if action.Action == "rollback" && (err != nil || selectedSchema != current.DatabaseSchema) {
			return errors.New("previous release uses an incompatible database schema")
		}
		if action.Action == "update" && (err != nil || !newerProductVersion(selected.Version, current.Version.Version)) {
			return errors.New("no newer application version is available")
		}
		if err == nil && current.Commit == selected.Commit {
			return errors.New("selected commit is already active")
		}
		task := &Task{ID: fmt.Sprintf("%d", time.Now().UnixNano()), Status: "running", Phase: "accepted", Commit: selected.Commit, Version: selected.Version, BuildNumber: selected.BuildNumber, Previous: previous, StartedAt: now()}
		m.state.Task = task
		m.state.LastError = ""
		m.logLocked("Accepted " + action.Action + " " + selected.Commit)
		if err := m.saveLocked(); err != nil {
			m.state.Task = nil
			return err
		}
		rollbackPath := m.state.Previous
		unlock = false
		go func() { defer m.op.Unlock(); m.deploy(selected, action.Action == "rollback", rollbackPath) }()
		return nil
	default:
		return errors.New("unsupported update action")
	}
	m.logLocked("Changed " + action.Action)
	return m.saveLocked()
}

func atomicJSONToken(path, token string) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".token-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.WriteString(token); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}

func (m *Manager) phase(phase, candidate string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.state.Task.Phase = phase
	if candidate != "" {
		m.state.Task.Candidate = candidate
	}
	m.logLocked(phase)
	return m.saveLocked()
}

func (m *Manager) finish(status string, err error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.state.Task.Status = status
	m.state.Task.FinishedAt = now()
	if err != nil {
		m.state.Task.Error = err.Error()
		m.state.LastError = err.Error()
	}
	m.logLocked(status + " " + m.state.Task.Commit)
	if saveErr := m.saveLocked(); saveErr != nil {
		m.state.LastError = "cannot persist update result"
	}
}

func (m *Manager) Loop(ctx context.Context) {
	// The first check runs as soon as the loop starts and repeats every five
	// minutes, so the console lists the available builds without a click.
	// A deployment still needs automatic updates on and nothing in the way.
	ticker := time.NewTicker(5 * time.Minute)
	defer ticker.Stop()
	for {
		m.refreshCatalog(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// refreshCatalog checks GitHub and, with automatic updates on, installs the
// newest build. A pinned version only skips the install; the catalog itself
// is refreshed either way, unless a task is running or needs attention.
func (m *Manager) refreshCatalog(ctx context.Context) {
	info := m.Info()
	if info.Updating || (info.Task != nil && info.Task.Status == "recovery_required") {
		return
	}
	checkCtx, cancel := context.WithTimeout(ctx, 35*time.Second)
	err := m.Check(checkCtx)
	cancel()
	if err != nil || info.Pinned || !info.Auto {
		return
	}
	info = m.Info()
	if len(info.Versions) > 0 && newerProductVersion(info.Versions[0].Version, info.Current.Version) {
		_ = m.Action(ctx, Action{Action: "update"})
	}
}

func (m *Manager) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /storage/list", m.storageHandler)
	mux.HandleFunc("POST /storage/remove", m.storageHandler)
	mux.HandleFunc("GET /info", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(m.Info())
	})
	mux.HandleFunc("POST /action", func(w http.ResponseWriter, r *http.Request) {
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
		decoder.DisallowUnknownFields()
		var action Action
		if err := decoder.Decode(&action); err != nil {
			http.Error(w, "invalid action", 400)
			return
		}
		var extra any
		if err := decoder.Decode(&extra); err != io.EOF {
			http.Error(w, "invalid trailing input", 400)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 35*time.Second)
		defer cancel()
		if err := m.Action(ctx, action); err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(409)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(m.Info())
	})
	return mux
}
