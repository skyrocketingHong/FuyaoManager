package caddymanage

import (
	"bytes"
	"context"
	"errors"
	"os"
	"strconv"
	"strings"
)

// LockBinaryUpdate shares the configuration deployment lock. Otherwise an
// accepted configuration change could land between validation and restart.
func (r *SystemRunner) LockBinaryUpdate(ctx context.Context) (*os.File, error) {
	e := NewEngine(RegistryRoot, StateRoot, r, r.GID)
	if err := e.ensureDir(StateRoot, 0710); err != nil {
		return nil, err
	}
	return e.lock(ctx)
}

func (r *SystemRunner) RunningBinary(ctx context.Context, binary string) (string, error) {
	pid, err := mainPID(ctx)
	if err != nil {
		return "", err
	}
	running, err := os.Stat("/proc/" + strconv.Itoa(pid) + "/exe")
	if err != nil {
		return "", ErrUnavailable
	}
	installed, err := os.Stat(binary)
	if err != nil || !os.SameFile(installed, running) {
		return "", errors.New("running Caddy does not match the managed executable")
	}
	return r.binaryVersion(ctx, binary)
}

func (r *SystemRunner) binaryVersion(ctx context.Context, binary string) (string, error) {
	out, err := r.binaryCommand(ctx, binary, "version")
	fields := strings.Fields(string(out))
	if err != nil || len(fields) == 0 || !strings.HasPrefix(fields[0], "v") {
		return "", errors.New("cannot read Caddy version")
	}
	return strings.TrimPrefix(fields[0], "v"), nil
}

// VerifyBinary compares the configuration adapted by the candidate, as the
// daemon account and with its environment, to the complete live configuration.
// It also detects custom modules the official binary would silently discard.
func (r *SystemRunner) VerifyBinary(ctx context.Context, binary, version string) error {
	got, err := r.binaryVersion(ctx, binary)
	if err != nil || got != version {
		return errors.New("Caddy binary version differs from the checked release")
	}
	oldModules, err := r.command(ctx, "list-modules", "--skip-standard")
	if err != nil {
		return errors.New("cannot inspect installed Caddy modules")
	}
	newModules, err := r.binaryCommand(ctx, binary, "list-modules", "--skip-standard")
	if err != nil || !bytes.Equal(oldModules, newModules) {
		return errors.New("Caddy custom modules differ; an operator build is required")
	}
	args := []string{"--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"}
	if _, err = r.binaryCommand(ctx, binary, append([]string{"validate"}, args...)...); err != nil {
		return errors.New("Caddy could not validate the complete configuration as the service account")
	}
	adapted, err := r.binaryCommand(ctx, binary, append([]string{"adapt"}, args...)...)
	if err != nil {
		return ErrValidation
	}
	adapted, err = NewEngine(RegistryRoot, StateRoot, r, r.GID).withApps(adapted)
	if err != nil {
		return err
	}
	if _, err = r.commandInput(ctx, binary, adapted, "validate", "--config", "-"); err != nil {
		return ErrValidation
	}
	want, err := canonicalConfigDigest(adapted, nil)
	if err != nil {
		return ErrValidation
	}
	live, err := r.Active(ctx)
	if err != nil {
		return ErrUnavailable
	}
	got, err = canonicalConfigDigest(live, nil)
	if err != nil || got != want {
		return errors.New("adapted and active Caddy configurations differ")
	}
	return nil
}
