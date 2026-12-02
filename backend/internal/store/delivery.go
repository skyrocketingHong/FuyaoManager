package store

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/staticpackage"
)

func RequireDeliveryWriter(ctx context.Context, tx pgx.Tx, site, user uuid.UUID) error {
	return lockBuildWriter(ctx, tx, site, user, true)
}

func lockBuildWriter(ctx context.Context, tx pgx.Tx, site, user uuid.UUID, deploy bool) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, AccountLifecycleLockKey); err != nil {
		return err
	}
	var role, status, platform, kind string
	err := tx.QueryRow(ctx, `SELECT m.role,u.status,u.platform_role,COALESCE((SELECT kind FROM caddy_sites WHERE site_id=m.site_id),'theme') FROM site_memberships m JOIN users u ON u.id=m.user_id WHERE m.site_id=$1 AND m.user_id=$2 FOR SHARE OF m,u`, site, user).Scan(&role, &status, &platform, &kind)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if status != "active" || (role != "editor" && role != "owner") || (deploy && kind != "theme" && (kind != "static" || role != "owner" || platform != "admin")) {
		return ErrOperatorForbidden
	}
	return nil
}

func (s *BuildStore) RecordStaticPackage(ctx context.Context, site, user, id uuid.UUID, dir string, identity staticpackage.Identity, spaFallback bool) (model.Build, error) {
	return s.recordStaticPackage(ctx, site, user, id, dir, identity, spaFallback, false)
}

func (s *BuildStore) RecordOriginalPackage(ctx context.Context, site, user, id uuid.UUID, dir string, identity staticpackage.Identity) (model.Build, error) {
	return s.recordStaticPackage(ctx, site, user, id, dir, identity, false, true)
}

func (s *BuildStore) recordStaticPackage(ctx context.Context, site, user, id uuid.UUID, dir string, identity staticpackage.Identity, spaFallback, original bool) (model.Build, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Build{}, err
	}
	defer tx.Rollback(context.Background())
	if err = lockPackageCommit(ctx, tx, id); err != nil {
		return model.Build{}, err
	}
	if err = lockBuildWriter(ctx, tx, site, user, true); err != nil {
		return model.Build{}, err
	}
	digests, err := json.Marshal(identity)
	if err != nil {
		return model.Build{}, err
	}
	hash, err := hex.DecodeString(identity.TreeDigest)
	if err != nil {
		return model.Build{}, err
	}
	tag, err := tx.Exec(ctx, `INSERT INTO site_builds(id,site_id,requested_by,theme_id,theme_version,manifest_digest,theme_config,site_settings,site_settings_revision,theme_selection_revision,status,artifact_path,input_digests,source_digest,source_file_count,started_at,finished_at,artifact_kind,static_spa_fallback)
	SELECT $1,$2,$3,'','',$4,'{}',jsonb_build_object('site',jsonb_build_object('name',settings.name,'description',settings.description,'defaultLocale',settings.default_locale)),
       settings.revision,0,'succeeded',$5,$6,$7,$8,now(),now(),'static_package',$9
       FROM site_settings settings JOIN caddy_sites c ON c.site_id=settings.site_id JOIN caddy_management m ON m.site_id=c.site_id
       WHERE settings.site_id=$2 AND c.present AND c.kind='static' FOR SHARE OF settings,c,m`, id, site, user, hash, dir, digests, identity.TreeDigest, identity.FileCount, spaFallback)
	if err != nil {
		return model.Build{}, err
	}
	if tag.RowsAffected() != 1 {
		return model.Build{}, ErrConflict
	}
	b, err := scanBuildRow(tx.QueryRow(ctx, `SELECT `+buildColumns+` FROM site_builds b WHERE id=$1`, id).Scan)
	if err != nil {
		return b, err
	}
	if original {
		changed, err := tx.Exec(ctx, `UPDATE caddy_sites c SET takeover_build_id=$2 FROM sites s
			WHERE s.id=c.site_id AND c.site_id=$1 AND c.takeover_state='pending' AND c.takeover_build_id IS NULL AND s.current_release_id IS NULL`, site, id)
		if err != nil {
			return b, err
		}
		if changed.RowsAffected() != 1 {
			return b, ErrConflict
		}
	}
	return b, tx.Commit(ctx)
}

func lockPackageCommit(ctx context.Context, tx pgx.Tx, id uuid.UUID) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('fuyao:static-upload:'||$1::text,0))`, id)
	return err
}

// StaticPackageCommitted waits out an ambiguous INSERT/COMMIT before the
// uploader or a replacement process can reclaim the corresponding directory.
func (s *BuildStore) StaticPackageCommitted(ctx context.Context, id uuid.UUID) (bool, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer tx.Rollback(context.Background())
	if err = lockPackageCommit(ctx, tx, id); err != nil {
		return false, err
	}
	var committed bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM site_builds WHERE id=$1)`, id).Scan(&committed)
	return committed, err
}
