// Package mediatask executes asynchronous album indexing for platform and
// site content. Tasks are persisted so failures carry reasons and restarts
// recover interrupted rows.
package mediatask

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"time"

	"github.com/google/uuid"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

// ContentRoots resolves a site's album directories.
type ContentRoots func(siteID uuid.UUID) (photosRoot, thumbnailsRoot, metadataRoot string, err error)

// Config assembles the runner. AlbumLock serializes the Node indexer
// against human album edits (the same per-site lock the API savers and the
// production build prepare hold); nil runs uncoordinated (tests with
// isolated directories).
type Config struct {
	Tasks        *store.MediaTaskStore
	IndexerPath  string
	ContentRoots ContentRoots
	AlbumLock    func(siteID uuid.UUID, fn func() error) error
	Logger       *slog.Logger
}

// Runner polls queued tasks and executes them one at a time.
type Runner struct {
	cfg    Config
	logger *slog.Logger
	stop   chan struct{}
	done   chan struct{}
}

// NewRunner assembles the runner.
func NewRunner(cfg Config) *Runner {
	if cfg.Logger == nil {
		cfg.Logger = slog.Default()
	}
	return &Runner{cfg: cfg, logger: cfg.Logger, stop: make(chan struct{}), done: make(chan struct{})}
}

// CheckIndexer verifies the installed processor and its runtime dependencies.
func (r *Runner) CheckIndexer(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	cmd := r.indexerCommand(ctx, []string{"--check"}, nil)
	return runCommand(cmd)
}

// Start recovers interrupted rows and launches the worker.
func (r *Runner) Start(ctx context.Context) error {
	if err := r.cfg.Tasks.RecoverInterrupted(ctx); err != nil {
		return err
	}
	go r.loop()
	return nil
}

// Stop waits for the worker to drain.
func (r *Runner) Stop() {
	close(r.stop)
	select {
	case <-r.done:
	case <-time.After(30 * time.Second):
	}
}

func (r *Runner) loop() {
	defer close(r.done)
	for {
		select {
		case <-r.stop:
			return
		case <-time.After(5 * time.Second):
		}
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
		task, ok, err := r.cfg.Tasks.ClaimNext(ctx)
		if err != nil {
			r.logger.Error("media task claim", "error", err)
			cancel()
			continue
		}
		if !ok {
			cancel()
			continue
		}
		r.run(ctx, task)
		cancel()
	}
}

func (r *Runner) run(ctx context.Context, task store.MediaTask) {
	started := time.Now()
	var err error
	if r.cfg.AlbumLock != nil {
		err = r.cfg.AlbumLock(task.SiteID, func() error {
			return r.runAlbumIndex(ctx, task)
		})
	} else {
		err = r.runAlbumIndex(ctx, task)
	}
	finishCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err == nil {
		if err := r.cfg.Tasks.MarkSucceeded(finishCtx, task.ID); err != nil {
			r.logger.Error("media task mark succeeded", "taskId", task.ID, "error", err)
		}
		r.logger.Info("media task succeeded", "taskId", task.ID, "siteId", task.SiteID, "elapsed", time.Since(started).Round(time.Millisecond))
		return
	}
	r.logger.Error("media task failed", "taskId", task.ID, "siteId", task.SiteID, "error", err)
	failure := model.MediaTaskFailure{Stage: "album-index", Message: err.Error()}
	if err := r.cfg.Tasks.MarkFailed(finishCtx, task.ID, failure); err != nil {
		r.logger.Error("media task mark failed", "taskId", task.ID, "error", err)
	}
}

// runAlbumIndex reads originals and writes thumbnails and metadata in the
// task's own content scope.
func (r *Runner) runAlbumIndex(ctx context.Context, task store.MediaTask) error {
	photos, thumbs, meta, err := r.cfg.ContentRoots(task.SiteID)
	if err != nil {
		return err
	}
	env := []string{
		"FUYAO_ALBUM_PHOTOS_DIR=" + photos,
		"FUYAO_ALBUM_THUMBNAILS_DIR=" + thumbs,
		"FUYAO_ALBUM_METADATA_DIR=" + meta,
	}
	return runCommand(r.indexerCommand(ctx, nil, env))
}

func (r *Runner) indexerCommand(ctx context.Context, flags, env []string) *exec.Cmd {
	return indexerCommand(ctx, r.cfg.IndexerPath, flags, env)
}

// PreparePublicAlbum is only called on the already copied, task-private tree.
// Derivatives and filtered documents must never be written to the source.
func PreparePublicAlbum(ctx context.Context, indexer, contentRoot string) error {
	root := filepath.Join(contentRoot, "albums")
	if _, err := os.Stat(root); err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	return runCommand(indexerCommand(ctx, indexer, []string{"--public-copy"}, []string{
		"FUYAO_PRIVATE_BUILD_COPY=" + contentRoot,
		"FUYAO_ALBUM_PHOTOS_DIR=" + filepath.Join(root, "photos"),
		"FUYAO_ALBUM_THUMBNAILS_DIR=" + filepath.Join(root, "thumbnails"),
		"FUYAO_ALBUM_METADATA_DIR=" + filepath.Join(root, "metadata"),
	}))
}

func indexerCommand(ctx context.Context, indexer string, flags, env []string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, "node", append([]string{indexer}, flags...)...)
	cmd.Dir = filepath.Dir(indexer)
	cmd.Env = append([]string{}, env...)
	for _, name := range []string{"PATH", "HOME", "TMPDIR", "LANG", "NODE_OPTIONS"} {
		if v, ok := os.LookupEnv(name); ok {
			cmd.Env = append(cmd.Env, name+"="+v)
		}
	}
	return cmd
}

func runCommand(cmd *exec.Cmd) error {
	out, err := cmd.CombinedOutput()
	if err != nil {
		tail := string(out)
		if len(tail) > 2000 {
			tail = tail[len(tail)-2000:]
		}
		return fmt.Errorf("%v: %s", err, tail)
	}
	return nil
}
