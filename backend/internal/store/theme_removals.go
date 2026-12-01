package store

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
)

var (
	ErrThemeInUse       = errors.New("theme registration is referenced")
	ErrThemePackageBusy = errors.New("theme package operation is in progress")
)

const themePackageLockKey = 0x74686d65 // thme

type ThemePackageRemoval struct {
	ID          uuid.UUID `json:"id"`
	ThemeID     string    `json:"themeId"`
	Version     string    `json:"version"`
	PackagePath string    `json:"-"`
}

// WithThemePackageLock serializes installations and deletions across processes.
func (s *Store) WithThemePackageLock(ctx context.Context, work func() error) error {
	conn, err := s.Pool.Acquire(ctx)
	if err != nil {
		return err
	}
	defer conn.Release()
	var locked bool
	if err := conn.QueryRow(ctx, `SELECT pg_try_advisory_lock($1)`, themePackageLockKey).Scan(&locked); err != nil {
		_ = conn.Hijack().Close(context.WithoutCancel(ctx))
		return err
	}
	if !locked {
		return ErrThemePackageBusy
	}
	defer func() {
		unlockCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		if err := conn.QueryRow(unlockCtx, `SELECT pg_advisory_unlock($1)`, themePackageLockKey).Scan(&locked); err != nil || !locked {
			_ = conn.Hijack().Close(unlockCtx)
		}
	}()
	return work()
}

// ListThemeCatalog reads the active catalog and its pending removals together
// so a version moving to cleanup appears once in the management view.
func (s *Store) ListThemeCatalog(ctx context.Context, includePending bool) ([]model.Theme, []ThemePackageRemoval, error) {
	if !includePending {
		themes, err := s.Themes.List(ctx)
		return themes, nil, err
	}
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, nil, err
	}
	defer tx.Rollback(context.WithoutCancel(ctx))
	themes, err := listThemes(ctx, tx)
	if err != nil {
		return nil, nil, err
	}
	removals, err := listThemePackageRemovals(ctx, tx)
	return themes, removals, err
}

func listThemePackageRemovals(ctx context.Context, db themeCatalogReader) ([]ThemePackageRemoval, error) {
	rows, err := db.Query(ctx, `SELECT id, theme_id, version FROM theme_package_removals ORDER BY theme_id, version, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var removals []ThemePackageRemoval
	for rows.Next() {
		var removal ThemePackageRemoval
		if err := rows.Scan(&removal.ID, &removal.ThemeID, &removal.Version); err != nil {
			return nil, err
		}
		removals = append(removals, removal)
	}
	return removals, rows.Err()
}

func (s *Store) ThemePackageRemovalPending(ctx context.Context, path string) (bool, error) {
	return themePackageRemovalPending(ctx, s.Pool, path)
}

func themePackageRemovalPending(ctx context.Context, db interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, path string) (bool, error) {
	var pending bool
	err := db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM theme_package_removals WHERE package_path = $1 OR
		starts_with($1, package_path || '/') OR
		starts_with(package_path, rtrim($1, '/') || '/'))`, path).Scan(&pending)
	return pending, err
}

// BeginThemeRemoval removes a version only if every referencing row is gone.
// For an installer-owned package, its verified path is saved in the same
// transaction so cleanup can resume by ID after an interruption.
func (s *Store) BeginThemeRemoval(ctx context.Context, auth AuthSession, id uuid.UUID, packagePath func(model.Theme) (string, error)) (ThemePackageRemoval, error) {
	var removal ThemePackageRemoval
	var authorized bool
	err := s.withActiveAdminSession(ctx, auth, func(tx pgx.Tx) error {
		authorized = true
		var err error
		removal, err = beginThemeRemoval(ctx, tx, id, packagePath)
		if err != nil {
			return err
		}
		return tx.Commit(ctx)
	})
	if !authorized && errors.Is(err, ErrNotFound) {
		return ThemePackageRemoval{}, ErrOperatorForbidden
	}
	return removal, err
}

func beginThemeRemoval(ctx context.Context, tx pgx.Tx, id uuid.UUID, packagePath func(model.Theme) (string, error)) (ThemePackageRemoval, error) {
	var removal ThemePackageRemoval
	err := tx.QueryRow(ctx, `SELECT id, theme_id, version, package_path FROM theme_package_removals WHERE id = $1`, id).
		Scan(&removal.ID, &removal.ThemeID, &removal.Version, &removal.PackagePath)
	if err == nil {
		if packagePath == nil {
			return removal, errors.New("managed theme package root is unavailable")
		}
		return removal, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return removal, err
	}
	theme, err := scanThemeRow(tx.QueryRow(ctx, `SELECT `+themeColumns+` FROM themes WHERE id = $1 FOR UPDATE`, id).Scan)
	if err != nil {
		return removal, err
	}
	// The frozen theme ID is only used for execution. Preserve the historical
	// result of finished tasks and let the FK protect queued and running work.
	if _, err := tx.Exec(ctx, `UPDATE site_media_tasks SET theme_id = NULL
		WHERE theme_id = $1 AND status IN ('succeeded', 'failed')`, id); err != nil {
		return removal, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM themes WHERE id = $1`, id); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23503" {
			return removal, ErrThemeInUse
		}
		return removal, err
	}
	removal = ThemePackageRemoval{ID: id, ThemeID: theme.ThemeID, Version: theme.Version}
	if packagePath != nil {
		removal.PackagePath, err = packagePath(theme)
		if err != nil {
			return removal, err
		}
	}
	if removal.PackagePath != "" {
		var shared bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM themes WHERE source_path = $1 OR
			starts_with(source_path, $1 || '/') OR
			starts_with($1, rtrim(source_path, '/') || '/'))`, removal.PackagePath).Scan(&shared); err != nil {
			return removal, err
		}
		if shared {
			return removal, ErrThemeInUse
		}
		if _, err := tx.Exec(ctx, `INSERT INTO theme_package_removals (id, theme_id, version, package_path) VALUES ($1,$2,$3,$4)`,
			removal.ID, removal.ThemeID, removal.Version, removal.PackagePath); err != nil {
			return removal, err
		}
	}
	return removal, nil
}

func (s *Store) CompleteThemePackageRemoval(ctx context.Context, id uuid.UUID) error {
	_, err := s.Pool.Exec(ctx, `DELETE FROM theme_package_removals WHERE id = $1`, id)
	return err
}
