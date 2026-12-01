package store

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
)

func (s *Store) CheckPublicPageOwner(ctx context.Context, siteID *uuid.UUID, actor uuid.UUID) error {
	return checkPublicPageOwner(ctx, s.Pool, siteID, actor)
}

func (s *Store) WithPublicPageOwnerSession(ctx context.Context, auth AuthSession, siteID *uuid.UUID, change func() error) error {
	return s.withActiveAdminSession(ctx, auth, func(tx pgx.Tx) error {
		if err := checkPublicPageOwner(ctx, tx, siteID, auth.User.ID); err != nil {
			return err
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		return change()
	})
}

// The legacy platform route has no site ID. Until inventory synchronization
// registers the site, the legacy resource belongs to the platform administrator.
func checkPublicPageOwner(ctx context.Context, q caddyReader, siteID *uuid.UUID, actor uuid.UUID) error {
	var role string
	var present bool
	err := q.QueryRow(ctx, `SELECT COALESCE(m.role, ''), c.present
	 FROM caddy_sites c LEFT JOIN site_memberships m ON m.site_id=c.site_id AND m.user_id=$1
	 WHERE c.kind=$2 AND ($3::uuid IS NULL OR c.site_id=$3)`, actor, PublicPageSiteKind, siteID).Scan(&role, &present)
	if errors.Is(err, pgx.ErrNoRows) && siteID == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && siteID != nil && role == "") {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if role != model.RoleOwner {
		return ErrOperatorForbidden
	}
	if !present {
		return ErrConflict
	}
	return nil
}
