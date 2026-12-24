package platformupdate

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
)

const caddyRepository = "caddyserver/caddy"

type caddyVerifier interface {
	RunningBinary(context.Context, string) (string, error)
	VerifyBinary(context.Context, string, string) error
}

func (m *Manager) caddyBinary() string { return filepath.Join(m.cfg.Root, "caddy", "caddy") }

// The host operator enrolls the binary explicitly. Never overwrite a package
// manager's Caddy or an executable reachable through an application-writable path.
func (m *Manager) caddyManaged() bool {
	binary := m.caddyBinary()
	resolved, err := filepath.EvalSymlinks("/usr/bin/caddy")
	if err != nil || resolved != binary || runtime.GOOS != "linux" {
		return false
	}
	for p := binary; ; p = filepath.Dir(p) {
		info, err := os.Lstat(p)
		if err != nil || info.Mode().Perm()&0022 != 0 || (p == binary && (!info.Mode().IsRegular() || info.Mode().Perm()&0111 == 0)) || (p != binary && !info.IsDir()) {
			return false
		}
		stat, ok := info.Sys().(*syscall.Stat_t)
		if !ok || stat.Uid != 0 {
			return false
		}
		if filepath.Dir(p) == p {
			return true
		}
	}
}

func caddyAsset(ctx context.Context, g *githubClient, path string) (string, githubAsset, error) {
	var release githubRelease
	if err := g.get(ctx, path, &release); err != nil {
		return "", githubAsset{}, err
	}
	version := strings.TrimPrefix(release.Tag, "v")
	if _, ok := productVersion(version); !ok || strings.ContainsAny(version, "-+") || release.Tag != "v"+version || release.Draft || release.Prerelease {
		return "", githubAsset{}, errors.New("invalid Caddy stable release")
	}
	name := "caddy_" + version + "_linux_" + runtime.GOARCH + ".tar.gz"
	for _, asset := range release.Assets {
		if asset.Name == name && asset.URL == "https://github.com/"+caddyRepository+"/releases/download/"+release.Tag+"/"+name &&
			len(asset.Digest) == 71 && strings.HasPrefix(asset.Digest, "sha256:") && asset.Size > 0 && asset.Size <= 256<<20 {
			return version, asset, nil
		}
	}
	return "", githubAsset{}, errors.New("no verified Caddy archive for this architecture")
}

func (m *Manager) checkCaddy(ctx context.Context) error {
	if !m.op.TryLock() {
		return errors.New("another update operation is in progress")
	}
	defer m.op.Unlock()
	if !m.caddyManaged() {
		return errors.New("Caddy executable is not enrolled in platform updates")
	}
	m.mu.Lock()
	m.checking = true
	m.mu.Unlock()
	defer func() {
		m.mu.Lock()
		m.checking = false
		m.mu.Unlock()
	}()
	var current, latest string
	var asset githubAsset
	runner, err := caddymanage.NewSystemRunner()
	if err == nil {
		current, err = runner.RunningBinary(ctx, m.caddyBinary())
	}
	if err == nil {
		m.reconcileCaddy(ctx, runner, current)
		latest, asset, err = caddyAsset(ctx, newGitHub(caddyRepository, ""), "/releases/latest")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.state.Caddy = CaddyState{Current: current, Latest: latest, CheckedAt: now()}
	m.state.CaddyDigest = asset.Digest
	if saveErr := m.saveLocked(); saveErr != nil {
		return saveErr
	}
	return err
}

// A check can acknowledge a service repaired by its operator without replaying
// the original installation or restarting a healthy web server.
func (m *Manager) reconcileCaddy(ctx context.Context, runner *caddymanage.SystemRunner, current string) {
	m.mu.Lock()
	task := m.state.Task
	m.mu.Unlock()
	if task == nil || task.Component != "caddy" || task.Status != "recovery_required" || (current != task.Version && current != task.Previous) {
		return
	}
	lock, err := runner.LockBinaryUpdate(ctx)
	if err != nil {
		return
	}
	defer lock.Close()
	if m.verifyCaddy(ctx, runner, current) == nil {
		if current == task.Version {
			m.finishCaddy(current, "succeeded", nil)
		} else {
			m.finishCaddy(current, "rolled_back", errors.New("previous Caddy service verified after operator recovery"))
		}
	}
}

func (m *Manager) admitCaddy(a Action) error {
	state := m.state.Caddy
	if m.state.Pinned || !m.caddyManaged() || state.Current != a.CurrentVersion || state.Latest != a.Version ||
		!newerProductVersion(a.Version, a.CurrentVersion) || m.state.CaddyDigest == "" {
		return errors.New("Caddy candidate changed, is pinned or is not newer; check again")
	}
	previous := m.state.Task
	m.state.Task = &Task{ID: strconv.FormatInt(time.Now().UnixNano(), 10), Component: "caddy", Status: "running", Phase: "accepted", Previous: a.CurrentVersion, Version: a.Version, StartedAt: now()}
	m.state.LastError = ""
	m.logLocked("Accepted Caddy " + a.CurrentVersion + " -> " + a.Version)
	if err := m.saveLocked(); err != nil {
		m.state.Task = previous
		return err
	}
	return nil
}

// Only the exact regular executable from the verified archive is materialized.
func extractCaddy(archive string, output *os.File) error {
	file, err := os.Open(archive)
	if err != nil {
		return err
	}
	defer file.Close()
	zr, err := gzip.NewReader(file)
	if err != nil {
		return err
	}
	defer zr.Close()
	tr := tar.NewReader(io.LimitReader(zr, 384<<20))
	found := false
	for {
		h, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
		if h.Name != "caddy" && h.Name != "./caddy" {
			continue
		}
		if found || h.Typeflag != tar.TypeReg || h.Size < 1 || h.Size > 256<<20 {
			return errors.New("invalid executable in Caddy archive")
		}
		if _, err := io.CopyN(output, tr, h.Size); err != nil {
			return err
		}
		found = true
	}
	if !found {
		return errors.New("Caddy archive lacks executable")
	}
	if err := output.Chmod(0755); err != nil {
		return err
	}
	return output.Sync()
}

func (m *Manager) stageCaddy(ctx context.Context, target, digest string) (string, error) {
	g := newGitHub(caddyRepository, "")
	version, asset, err := caddyAsset(ctx, g, "/releases/tags/v"+target)
	if err != nil {
		return "", err
	}
	if version != target || asset.Digest != digest {
		return "", errors.New("checked Caddy release asset changed")
	}
	work, err := os.MkdirTemp(filepath.Join(m.cfg.Root, "update"), "caddy-*")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(work)
	archive := filepath.Join(work, "release.tar.gz")
	if err := g.downloadAsset(ctx, "v"+version, asset.Name, asset, archive); err != nil {
		return "", err
	}
	output, err := os.CreateTemp(filepath.Dir(m.caddyBinary()), ".candidate-*")
	if err != nil {
		return "", err
	}
	err = extractCaddy(archive, output)
	closeErr := output.Close()
	if err = errors.Join(err, closeErr); err != nil {
		os.Remove(output.Name())
		return "", err
	}
	return output.Name(), nil
}

func (m *Manager) deployCaddy(current, target, digest string) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	err := m.phase("downloading", "")
	var candidate string
	if err == nil {
		candidate, err = m.stageCaddy(ctx, target, digest)
	}
	if err != nil {
		m.finish("failed", err)
		return
	}
	defer os.Remove(candidate)
	runner, err := caddymanage.NewSystemRunner()
	if err != nil {
		m.finish("failed", err)
		return
	}
	lock, err := runner.LockBinaryUpdate(ctx)
	if err != nil {
		m.finish("failed", err)
		return
	}
	defer lock.Close()
	binary := m.caddyBinary()
	active, err := runner.RunningBinary(ctx, binary)
	if !m.caddyManaged() || err != nil || active != current {
		m.finish("failed", errors.New("Caddy installation changed after confirmation"))
		return
	}
	m.activateCaddy(ctx, runner, candidate, current, target)
}

func (m *Manager) activateCaddy(ctx context.Context, runner caddyVerifier, candidate, current, target string) {
	binary := m.caddyBinary()
	if err := runner.VerifyBinary(ctx, candidate, target); err != nil {
		m.finish("failed", err)
		return
	}
	backup := binary + ".previous"
	if err := linkBackup(binary, backup); err != nil {
		m.finish("failed", err)
		return
	}
	if err := m.phase("switching", ""); err != nil {
		m.finish("failed", err)
		return
	}
	if err := replaceCaddy(candidate, binary); err == nil {
		err = m.restartCaddy(ctx, runner, target)
		if err == nil {
			m.finishCaddy(target, "succeeded", nil)
			return
		}
	}
	m.restoreCaddy(runner, current)
}

func linkBackup(binary, backup string) error {
	// Both names live in the root-owned binary directory. Removing a previous
	// backup leaves the installed binary in place until the new link is durable.
	if err := os.Remove(backup); err != nil && !os.IsNotExist(err) {
		return err
	}
	if err := os.Link(binary, backup); err != nil {
		return err
	}
	return syncCaddyDir(binary)
}

func replaceCaddy(source, target string) error {
	if err := os.Rename(source, target); err != nil {
		return err
	}
	return syncCaddyDir(target)
}

func syncCaddyDir(path string) error {
	dir, err := os.Open(filepath.Dir(path))
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}

func (m *Manager) verifyCaddy(ctx context.Context, runner caddyVerifier, version string) error {
	current, err := runner.RunningBinary(ctx, m.caddyBinary())
	if err != nil || current != version {
		return errors.New("running Caddy did not match the expected executable")
	}
	return runner.VerifyBinary(ctx, m.caddyBinary(), version)
}

func (m *Manager) restartCaddy(ctx context.Context, runner caddyVerifier, version string) error {
	if err := m.run(ctx, "/usr/bin/systemctl", "restart", "caddy.service"); err != nil {
		return err
	}
	return m.verifyCaddy(ctx, runner, version)
}

func (m *Manager) finishCaddy(version, status string, err error) {
	m.mu.Lock()
	m.state.LastError = ""
	m.state.Task.Error = ""
	m.state.Caddy.Current = version
	m.mu.Unlock()
	m.finish(status, err)
}

func (m *Manager) restoreCaddy(runner caddyVerifier, previous string) {
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	if err := m.verifyCaddy(ctx, runner, previous); err == nil {
		m.finishCaddy(previous, "rolled_back", errors.New("previous Caddy remains active"))
		return
	}
	binary := m.caddyBinary()
	// Keep the backup even if the supervisor is interrupted during recovery.
	restore := binary + ".restore"
	if err := linkBackup(binary+".previous", restore); err != nil || replaceCaddy(restore, binary) != nil || m.restartCaddy(ctx, runner, previous) != nil {
		m.finishCaddy("", "recovery_required", errors.New("previous Caddy service could not be verified; operator recovery required"))
		return
	}
	m.finishCaddy(previous, "rolled_back", errors.New("Caddy activation failed; previous executable and configuration verified"))
}

func (m *Manager) recoverCaddy(task *Task) {
	if task.Phase != "switching" {
		m.finish("failed", errors.New("Caddy update interrupted before activation"))
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	runner, err := caddymanage.NewSystemRunner()
	if err != nil || !m.caddyManaged() {
		m.finishCaddy("", "recovery_required", errors.New("interrupted Caddy installation needs operator recovery"))
		return
	}
	lock, err := runner.LockBinaryUpdate(ctx)
	if err != nil {
		m.finishCaddy("", "recovery_required", err)
		return
	}
	defer lock.Close()
	if m.verifyCaddy(ctx, runner, task.Version) == nil {
		m.finishCaddy(task.Version, "succeeded", nil)
	} else {
		m.restoreCaddy(runner, task.Previous)
	}
}
