package publish

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

var ErrArtifactProtected = errors.New("artifact is live, in use, or unavailable for deletion")
var ErrArtifactReferenced = errors.New("build is still referenced by release history")

// ArtifactCleaner removes generated files and optionally their history records.
type ArtifactCleaner struct {
	Store        *store.Store
	BuildsRoot   string
	ReleasesRoot string
	Activation   ActivationBridge
	PreviewInUse func(uuid.UUID, uuid.UUID) bool
}

func (c *ArtifactCleaner) Delete(ctx context.Context, siteID, actor uuid.UUID, ids []uuid.UUID, releases, deleteRecords bool) error {
	// First make the whole batch unservable durably. A crash during filesystem
	// cleanup leaves a retryable record, and prevents reusing the same directory
	// for another publication until its previous contents have been removed.
	if err := c.cleanupPhase(ctx, siteID, actor, ids, releases, deleteRecords, false); err != nil {
		return err
	}
	return c.cleanupPhase(ctx, siteID, actor, ids, releases, deleteRecords, true)
}

type artifactTarget struct {
	state string
	paths []string
}

func (c *ArtifactCleaner) cleanupPhase(ctx context.Context, siteID, actor uuid.UUID, ids []uuid.UUID, releases, deleteRecords, remove bool) error {
	if !releases && c.PreviewInUse != nil {
		for _, id := range ids {
			if c.PreviewInUse(siteID, id) {
				return ErrArtifactProtected
			}
		}
	}
	var session ActivationSession
	if releases && c.Activation != nil {
		var err error
		session, err = c.Activation.Begin(ctx, siteID, actor)
		if err != nil {
			return err
		}
	}
	var tx pgx.Tx
	if session != nil {
		tx = session.Tx()
		defer session.Abort(context.WithoutCancel(ctx))
	} else {
		var err error
		tx, err = c.Store.Pool.Begin(ctx)
		if err != nil {
			return err
		}
		defer tx.Rollback(context.WithoutCancel(ctx))
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, store.AccountLifecycleLockKey); err != nil {
			return err
		}
		if err := c.Store.Releases.AcquirePublishLock(ctx, tx, siteID); err != nil {
			return err
		}
	}
	var allowed bool
	err := tx.QueryRow(ctx, `SELECT m.role='owner' AND u.platform_role='admin' AND u.status='active'
		FROM site_memberships m JOIN users u ON u.id=m.user_id
		WHERE m.site_id=$1 AND m.user_id=$2`, siteID, actor).Scan(&allowed)
	if errors.Is(err, pgx.ErrNoRows) {
		return store.ErrNotFound
	}
	if err != nil {
		return err
	}
	if !allowed {
		return store.ErrOperatorForbidden
	}

	table, base := "site_builds", c.BuildsRoot
	if releases {
		table, base = "site_releases", c.ReleasesRoot
	}
	root, err := os.OpenRoot(base)
	if err != nil {
		return err
	}
	defer root.Close()
	targets := make([]artifactTarget, len(ids))
	for i, id := range ids {
		if releases {
			targets[i], err = c.releaseArtifact(ctx, tx, root, siteID, id, deleteRecords)
		} else {
			targets[i], err = c.buildArtifact(ctx, tx, siteID, id, deleteRecords)
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return store.ErrNotFound
		}
		if err != nil {
			return err
		}
		for _, path := range targets[i].paths {
			if err := verifyArtifactDirectory(root, path); err != nil {
				return err
			}
		}
	}
	for i, target := range targets {
		id := ids[i]
		state := "deleting"
		if remove {
			for _, path := range target.paths {
				if err := removeFrozenArtifact(root, path); err != nil {
					return err
				}
			}
			if deleteRecords {
				if _, err := tx.Exec(ctx, `DELETE FROM `+table+` WHERE id=$1`, id); err != nil {
					return err
				}
				continue
			}
			state = "deleted"
		}
		// Older file-only cleanups already made this row unservable. In
		// particular, a retired release's directory may have been reused.
		if target.state == "deleted" {
			continue
		}
		if _, err := tx.Exec(ctx, `UPDATE `+table+` SET artifact_state=$2 WHERE id=$1`, id, state); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func (c *ArtifactCleaner) buildArtifact(ctx context.Context, tx pgx.Tx, siteID, id uuid.UUID, deleteRecords bool) (artifactTarget, error) {
	name := filepath.Join(id.String(), "artifacts")
	var target artifactTarget
	var status string
	var path *string
	var deploymentPending bool
	err := tx.QueryRow(ctx, `SELECT artifact_state,status,artifact_path,COALESCE(deployment_status IN ('waiting','publishing'),false)
		FROM site_builds WHERE site_id=$1 AND id=$2 FOR UPDATE`, siteID, id).Scan(&target.state, &status, &path, &deploymentPending)
	if err != nil {
		return target, err
	}
	if deploymentPending {
		return artifactTarget{}, ErrArtifactProtected
	}
	if target.state == "deleted" && !deleteRecords {
		return target, nil
	}
	if status != model.BuildStatusSucceeded && (!deleteRecords || status != model.BuildStatusFailed) {
		return artifactTarget{}, ErrArtifactProtected
	}
	if (path != nil && filepath.Clean(*path) != filepath.Join(c.BuildsRoot, name)) || (status == model.BuildStatusSucceeded && path == nil) {
		return artifactTarget{}, ErrArtifactProtected
	}
	var reserved bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM site_network_entries WHERE build_id=$1 AND kind='preview')`, id).
		Scan(&reserved); err != nil {
		return artifactTarget{}, err
	}
	if reserved {
		return artifactTarget{}, ErrArtifactProtected
	}
	if deleteRecords {
		// Managed publications can use media from the private build directory,
		// even when its preview artifacts were already removed.
		var referenced bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM site_releases WHERE build_id=$1)`, id).Scan(&referenced); err != nil {
			return artifactTarget{}, err
		}
		if referenced {
			return artifactTarget{}, ErrArtifactReferenced
		}
		name = id.String()
	}
	target.paths = []string{name}
	return target, nil
}

func (c *ArtifactCleaner) releaseArtifact(ctx context.Context, tx pgx.Tx, root *os.Root, siteID, id uuid.UUID, deleteRecords bool) (artifactTarget, error) {
	var target artifactTarget
	var status, dir string
	var buildID uuid.UUID
	var current bool
	err := tx.QueryRow(ctx, `SELECT r.artifact_state,r.status,r.release_dir,r.build_id,(s.current_release_id IS NOT DISTINCT FROM r.id)
		FROM site_releases r JOIN sites s ON s.id=r.site_id WHERE r.site_id=$1 AND r.id=$2`,
		siteID, id).Scan(&target.state, &status, &dir, &buildID, &current)
	if err != nil || target.state == "deleted" && !deleteRecords {
		return target, err
	}
	if current || dir != buildID.String() || (status != model.ReleaseStatusSuperseded && (!deleteRecords || status != model.ReleaseStatusFailed)) {
		return artifactTarget{}, ErrArtifactProtected
	}
	if deleteRecords {
		target.paths = append(target.paths, filepath.Join(siteID.String(), ".staging", id.String()))
	}
	if target.state == "deleted" {
		return target, nil
	}
	if status == model.ReleaseStatusFailed {
		owned, err := c.Store.Releases.BuildHasActiveReleaseWithinTx(ctx, tx, siteID, buildID)
		if err != nil || owned {
			return target, err
		}
	}
	// A legacy pointer can still serve the previous database release when edge
	// application failed. Edge writes share the same advisory lock.
	link, err := root.Readlink(filepath.Join(siteID.String(), "current"))
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return artifactTarget{}, ErrArtifactProtected
	}
	if filepath.Base(filepath.Clean(link)) == dir {
		return artifactTarget{}, ErrArtifactProtected
	}
	target.paths = append(target.paths, filepath.Join(siteID.String(), dir))
	return target, nil
}

func verifyArtifactDirectory(root *os.Root, name string) error {
	for path := name; path != "."; path = filepath.Dir(path) {
		info, err := root.Lstat(path)
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return err
		}
		if !info.IsDir() {
			return fmt.Errorf("%w: unexpected directory type", ErrArtifactProtected)
		}
	}
	return nil
}

func removeFrozenArtifact(root *os.Root, name string) error {
	if err := fs.WalkDir(root.FS(), filepath.ToSlash(name), func(path string, entry fs.DirEntry, err error) error {
		if errors.Is(err, fs.ErrNotExist) {
			return nil
		}
		if err != nil || !entry.IsDir() {
			return err
		}
		// Only directory entries need write access for unlink. Never chmod links.
		return root.Chmod(filepath.FromSlash(path), 0o755)
	}); err != nil {
		return err
	}
	return root.RemoveAll(name)
}
