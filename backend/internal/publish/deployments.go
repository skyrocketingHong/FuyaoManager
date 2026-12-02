package publish

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

// RunDeployments consumes explicit deployment requests across processes. Holding
// the transaction advisory lock through activation makes a previously unfinished
// publishing record safe to reconcile; the external action is never replayed.
func (m *Manager) RunDeployments(ctx context.Context, legacyEnabled bool) {
	for ctx.Err() == nil {
		worked, err := m.deploymentStep(ctx, legacyEnabled)
		if err != nil && ctx.Err() == nil {
			m.logger.Error("process theme deployment", "error", err)
		}
		if worked && err == nil {
			continue
		}
		timer := time.NewTimer(3 * time.Second)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

func (m *Manager) deploymentStep(ctx context.Context, legacyEnabled bool) (bool, error) {
	leader, err := m.pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer leader.Rollback(context.Background())
	var owned bool
	if err = leader.QueryRow(ctx, `SELECT CASE WHEN EXISTS(SELECT 1 FROM site_builds
		  WHERE deployment_status='publishing' OR (deployment_status='waiting' AND status IN ('succeeded','failed')))
		  THEN pg_try_advisory_xact_lock(hashtextextended('fuyao:theme-deployments',0)) ELSE false END`).Scan(&owned); err != nil || !owned {
		return false, err
	}
	// A committed live/superseded record proves the outcome, including a
	// completed deployment whose client disconnected before reading its reply.
	_, err = m.pool.Exec(ctx, `UPDATE site_builds b SET deployment_status=CASE WHEN EXISTS
		(SELECT 1 FROM site_releases r WHERE r.build_id=b.id AND r.status IN ('live','superseded')) THEN 'live' ELSE 'interrupted' END,
		deployment_release_id=(SELECT r.id FROM site_releases r WHERE r.build_id=b.id AND r.status IN ('live','superseded') ORDER BY activated_at DESC LIMIT 1)
		WHERE deployment_status='publishing'`)
	if err != nil {
		return false, err
	}
	_, err = m.pool.Exec(ctx, `UPDATE site_builds SET deployment_status='failed' WHERE deployment_status='waiting' AND status='failed'`)
	if err != nil {
		return false, err
	}
	var id, site, actor uuid.UUID
	var managed bool
	err = m.pool.QueryRow(ctx, `UPDATE site_builds b SET deployment_status='publishing' WHERE b.id=(SELECT id FROM site_builds WHERE status='succeeded' AND deployment_status='waiting' ORDER BY created_at LIMIT 1) RETURNING b.id,b.site_id,b.requested_by,EXISTS(SELECT 1 FROM caddy_sites WHERE site_id=b.site_id)`).Scan(&id, &site, &actor, &managed)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	status := "failed"
	var rid *uuid.UUID
	if managed || legacyEnabled {
		release, publishErr := m.publish(ctx, site, id, actor, []string{"manual"}, true, "")
		if ctx.Err() != nil {
			return true, ctx.Err()
		}
		if release.ID != uuid.Nil {
			rid = &release.ID
		}
		if publishErr == nil && release.Status == model.ReleaseStatusLive {
			status = "live"
		} else if errors.Is(publishErr, store.ErrOperatorForbidden) || errors.Is(publishErr, store.ErrNotFound) {
			status = "failed"
		} else if release.ID == uuid.Nil && !errors.Is(publishErr, ErrBuildNotPublishable) {
			// Leave the record for reconciliation against committed release history.
			return true, publishErr
		}
	}
	_, err = m.pool.Exec(ctx, `UPDATE site_builds SET deployment_status=$2,deployment_release_id=$3 WHERE id=$1 AND deployment_status='publishing'`, id, status, rid)
	return true, err
}
