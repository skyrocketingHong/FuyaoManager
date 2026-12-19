package store

import (
	"context"

	"github.com/jackc/pgx/v5"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
)

// WithActiveAdminSession holds the account lifecycle lock while an active
// administrator with a full session makes an external configuration change.
func (s *Store) WithActiveAdminSession(ctx context.Context, auth AuthSession, change func(context.Context) error) error {
	return s.withActiveAdminSession(ctx, auth, func(pgx.Tx) error { return change(ctx) })
}

func (s *Store) withActiveAdminSession(ctx context.Context, auth AuthSession, change func(pgx.Tx) error) error {
	tx, err := s.beginAccountLifecycle(ctx, auth.User.ID)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var valid bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM sessions WHERE id=$1 AND user_id=$2 AND kind=$3 AND expires_at>now() AND revoked_at IS NULL FOR SHARE)`, auth.Session.ID, auth.User.ID, model.SessionKindFull).Scan(&valid)
	if err != nil {
		return err
	}
	if !valid {
		return ErrOperatorForbidden
	}
	return change(tx)
}

// WithReleaseCleanup blocks registration changes until the updater finishes
// consuming the protected source paths. No source path reaches the browser.
func (s *Store) WithReleaseCleanup(ctx context.Context, auth AuthSession, remove func([]model.Theme) error) error {
	return s.withActiveAdminSession(ctx, auth, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "LOCK TABLE themes IN SHARE MODE"); err != nil {
			return err
		}
		themes, err := listThemes(ctx, tx)
		if err != nil {
			return err
		}
		return remove(themes)
	})
}
