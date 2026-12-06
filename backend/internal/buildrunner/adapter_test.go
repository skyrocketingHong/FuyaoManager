//go:build unix

package buildrunner

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
)

func TestBuildCommandFailureDistinguishesExitSignalAndInterruption(t *testing.T) {
	const timeout = 500 * time.Millisecond
	r := NewRunner(Config{BuildsRoot: t.TempDir(), BuildTimeout: timeout})
	t.Cleanup(r.cancel)
	build := model.Build{ID: uuid.New()}
	taskDir := filepath.Join(r.cfg.BuildsRoot, build.ID.String())
	if err := os.Mkdir(taskDir, 0o700); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name     string
		script   string
		message  string
		exitCode int
	}{
		{name: "exit", script: "exit 23", message: "exited with code 23", exitCode: 23},
		{name: "signal", script: "kill -KILL $$", message: "terminated (signal: killed)"},
		{name: "timeout", script: "sleep 10", message: "reached its 500ms time limit"},
		{name: "shutdown", script: "sleep 10", message: "interrupted by server shutdown"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx := r.buildCtx
			if tc.name == "timeout" {
				var cancel context.CancelFunc
				ctx, cancel = context.WithTimeout(ctx, timeout)
				defer cancel()
			}
			if tc.name == "shutdown" {
				r.cancel()
			}
			err := r.runCommand(ctx, build, "build", taskDir, []string{"sh", "-c", tc.script}, nil)
			if err == nil {
				t.Fatal("command unexpectedly succeeded")
			}
			failure := r.buildFailure(ctx, commandFailure("build", err))
			if failure.Stage != "build" || !strings.Contains(failure.Message, tc.message) {
				t.Fatalf("failure = %+v, want build stage and %q", failure, tc.message)
			}
			switch {
			case tc.exitCode == 0 && failure.ExitCode != nil:
				t.Fatalf("unexpected exit code %d", *failure.ExitCode)
			case tc.exitCode > 0 && (failure.ExitCode == nil || *failure.ExitCode != tc.exitCode):
				t.Fatalf("failure = %+v, want exit code %d", failure, tc.exitCode)
			}
		})
	}
}
