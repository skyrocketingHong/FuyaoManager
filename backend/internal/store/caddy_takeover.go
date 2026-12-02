package store

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Store) CaddyInventoryOwner(ctx context.Context) (*uuid.UUID, error) {
	var admin *uuid.UUID
	err := s.Pool.QueryRow(ctx, `WITH admins AS (SELECT id FROM users WHERE status='active' AND platform_role='admin')
		SELECT COALESCE((SELECT a.actor_id FROM audit_events a JOIN admins u ON u.id=a.actor_id
			WHERE a.operation='syncCaddySites' AND a.outcome='success' ORDER BY a.created_at DESC,a.id DESC LIMIT 1),
			(SELECT id FROM admins WHERE (SELECT count(*) FROM admins)=1)) WHERE EXISTS(SELECT 1 FROM admins)`).Scan(&admin)
	return admin, err
}

// ProcessNextCaddyTakeover keeps the worker lock through publication and the
// per-site receipt. API-triggered operations retain their own ownership locks.
func (s *Store) ProcessNextCaddyTakeover(ctx context.Context, run func(id uuid.UUID, owner, build, live *uuid.UUID) string) (bool, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer tx.Rollback(context.Background())
	var leader bool
	err = tx.QueryRow(ctx, `SELECT CASE WHEN EXISTS (SELECT 1 FROM caddy_sites WHERE present AND takeover_state='pending') THEN pg_try_advisory_xact_lock(hashtextextended('fuyao:caddy-takeover',0)) ELSE false END`).Scan(&leader)
	if err != nil || !leader {
		return false, err
	}
	var id uuid.UUID
	var owner, build, live *uuid.UUID
	err = tx.QueryRow(ctx, `SELECT c.site_id,c.takeover_build_id,si.current_release_id,
		(SELECT u.id FROM users u JOIN site_memberships m ON u.id=m.user_id WHERE m.site_id=c.site_id AND m.role='owner' AND u.platform_role='admin' AND u.status='active' ORDER BY u.created_at,u.id LIMIT 1)
		FROM caddy_sites c JOIN sites si ON c.site_id=si.id WHERE c.present AND c.takeover_state='pending' ORDER BY c.synced_at,c.site_id LIMIT 1`).Scan(&id, &build, &live, &owner)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}

	reason := run(id, owner, build, live)
	if ctx.Err() != nil {
		return false, ctx.Err()
	}
	state := "complete"
	if reason != "" {
		state = "blocked"
	}
	if _, err = tx.Exec(ctx, `UPDATE caddy_sites SET takeover_state=$2,takeover_reason=$3 WHERE site_id=$1 AND takeover_state='pending'`, id, state, reason); err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}

func (s *Store) RetryCaddyTakeover(ctx context.Context, id, actor uuid.UUID) error {
	tx, err := s.beginAccountLifecycle(ctx, actor)
	if err != nil {
		return err
	}
	defer tx.Rollback(context.Background())
	tag, err := tx.Exec(ctx, `UPDATE caddy_sites c SET takeover_state='pending',takeover_reason='',takeover_build_id=NULL
		FROM site_memberships m WHERE c.site_id=$1 AND m.site_id=c.site_id AND m.user_id=$2 AND m.role='owner' AND c.present AND c.takeover_state='blocked'`, id, actor)
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return ErrConflict
	}
	event := AuditEvent{ActorID: &actor, SiteID: &id, ResourceID: id.String(), Operation: "retryCaddyTakeover", Status: 200}
	if err = appendAudit(ctx, tx, event); err != nil {
		return err
	}
	if err = tx.Commit(ctx); err == nil {
		if req := AuditRequestFrom(ctx); req != nil {
			req.Committed = true
		}
	}
	return err
}
