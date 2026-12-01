package store

import (
	"context"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
)

// WithActiveAdminSession holds the account lifecycle lock while an active
// administrator with a full session makes an external configuration change.
func (s *Store) WithActiveAdminSession(ctx context.Context, auth AuthSession, change func(context.Context) error) error {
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
	return change(ctx)
}
