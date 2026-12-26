// Package platformupdate adapts robot-platform's independent update manager,
// checked candidates, pinned channels and verified rollback to GitHub releases
// and FuyaoManager's systemd installation. The application never installs files.
package platformupdate

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

var shaPattern = regexp.MustCompile(`^[a-f0-9]{40}$`)
var repositoryPattern = regexp.MustCompile(`^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$`)

type Config struct {
	Decorations    bool          `json:"decorations,omitempty"`
	Storage        StoragePolicy `json:"storage,omitempty"`
	Repository     string        `json:"repository"`
	Root           string        `json:"root"`
	Socket         string        `json:"socket"`
	Group          string        `json:"group"`
	HealthURL      string        `json:"healthUrl"`
	PrepareCommand string        `json:"prepareCommand"`
}

func (c Config) Validate() error {
	if !repositoryPattern.MatchString(c.Repository) || c.Repository == "../.." {
		return errors.New("invalid GitHub repository")
	}
	if !filepath.IsAbs(c.Root) || !filepath.IsAbs(c.Socket) || !filepath.IsAbs(c.PrepareCommand) || c.Group == "" {
		return errors.New("root, socket, group and prepare command must be configured")
	}
	if c.HealthURL != "http://127.0.0.1:8787/api/v1/version" {
		return errors.New("health URL must be the fixed local application endpoint")
	}
	return nil
}

type Version struct {
	Version     string `json:"version"`
	BuildNumber string `json:"buildNumber,omitempty"`
	Commit      string `json:"commit"`
	RunID       int64  `json:"runId"`
	Attempt     int    `json:"attempt"`
	Branch      string `json:"branch"`
	CreatedAt   string `json:"createdAt"`
	URL         string `json:"url"`
}

type Manifest struct {
	Version
	Format         int               `json:"format"`
	Repository     string            `json:"repository"`
	Architecture   string            `json:"architecture"`
	DatabaseSchema int               `json:"databaseSchema"`
	Files          map[string]string `json:"files"`
}

type Action struct {
	Action         string  `json:"action"`
	CurrentVersion string  `json:"currentVersion,omitempty"`
	Version        string  `json:"version,omitempty"`
	RunID          int64   `json:"runId,omitempty"`
	Commit         string  `json:"commit,omitempty"`
	Channel        string  `json:"channel,omitempty"`
	On             *bool   `json:"on,omitempty"`
	Token          *string `json:"token,omitempty"`
}

type Task struct {
	BuildNumber string `json:"buildNumber,omitempty"`
	Version     string `json:"version,omitempty"`
	// Component names the part a task switches: empty for the service with
	// its console, "frontend" for console assets, "decorations" for independent
	// browser releases and "caddy" for the web server.
	Component  string `json:"component,omitempty"`
	ID         string `json:"id"`
	Status     string `json:"status"`
	Phase      string `json:"phase"`
	Commit     string `json:"commit"`
	Previous   string `json:"-"`
	Candidate  string `json:"-"`
	StartedAt  string `json:"startedAt"`
	FinishedAt string `json:"finishedAt,omitempty"`
	Error      string `json:"error,omitempty"`
}

type Status struct {
	Enabled            bool        `json:"enabled"`
	Repository         string      `json:"repository"`
	Channel            string      `json:"channel"`
	Auto               bool        `json:"auto"`
	Pinned             bool        `json:"pinned"`
	Checking           bool        `json:"checking"`
	Updating           bool        `json:"updating"`
	TokenSet           bool        `json:"tokenSet"`
	ManagerBuildNumber string      `json:"managerBuildNumber,omitempty"`
	ManagerVersion     string      `json:"managerVersion,omitempty"`
	ManagerCommit      string      `json:"managerCommit"`
	Current            Version     `json:"current"`
	Previous           *Version    `json:"previous"`
	Versions           []Version   `json:"versions"`
	Task               *Task       `json:"task"`
	Caddy              *CaddyState `json:"caddy,omitempty"`

	Decorations *DecorationState `json:"decorations,omitempty"`
	// Frontend reports the console release behind the updater's own console
	// pointer; nil means the installation has no pointer yet and the
	// console still follows the service release.
	Frontend  *ComponentState `json:"frontend,omitempty"`
	LastCheck string          `json:"lastCheck"`
	LastError string          `json:"lastError"`
	Logs      []string        `json:"logs"`
}

// ComponentState reports which release one part of the installation
// serves: here the console assets.
type ComponentState struct {
	Current  Version  `json:"current"`
	Previous *Version `json:"previous"`
	// Managed is always true while the pointer exists; it is kept explicit
	// so clients can tell a managed console from a following one.
	Managed bool `json:"managed"`
}

type CaddyState struct {
	Current   string `json:"current"`
	Latest    string `json:"latest"`
	CheckedAt string `json:"checkedAt"`
}

type DecorationState struct {
	Current     string `json:"current"`
	Previous    string `json:"previous"`
	CanRollback bool   `json:"canRollback"`
	Latest      string `json:"latest"`
	CheckedAt   string `json:"checkedAt"`
}

type diskState struct {
	Decorations              DecorationState `json:"decorations,omitempty"`
	DecorationDigest         string          `json:"decorationDigest,omitempty"`
	DecorationPreviousDigest string          `json:"decorationPreviousDigest,omitempty"`

	Caddy         CaddyState `json:"caddy,omitempty"`
	CaddyDigest   string     `json:"caddyDigest,omitempty"`
	Channel       string     `json:"channel"`
	Auto          bool       `json:"auto"`
	Pinned        bool       `json:"pinned"`
	Previous      string     `json:"previous"`
	Task          *Task      `json:"task"`
	TaskPrevious  string     `json:"taskPrevious"`
	TaskCandidate string     `json:"taskCandidate"`
	LastCheck     string     `json:"lastCheck"`
	LastError     string     `json:"lastError"`
	Logs          []string   `json:"logs"`
	// Versions is the last catalog GitHub answered, kept across restarts so
	// the console lists the available builds without a fresh check first.
	Versions []Version `json:"versions,omitempty"`
}

func now() string { return time.Now().UTC().Format(time.RFC3339) }

func readManifest(dir string) (Manifest, error) {
	var m Manifest
	raw, err := os.ReadFile(filepath.Join(dir, "release.json"))
	if err != nil {
		return m, err
	}
	err = json.Unmarshal(raw, &m)
	return m, err
}

func atomicJSON(path string, value any) error {
	return atomicJSONMode(path, value, 0600)
}

func atomicJSONMode(path string, value any, mode os.FileMode) error {
	raw, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".state-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(raw); err == nil {
		err = f.Chmod(mode)
	}
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err = os.Rename(f.Name(), path); err != nil {
		return err
	}
	d, err := os.Open(filepath.Dir(path))
	if err != nil {
		return err
	}
	defer d.Close()
	return d.Sync()
}

func releaseTag(v Version) string { return fmt.Sprintf("build-%d-%d", v.RunID, v.Attempt) }
