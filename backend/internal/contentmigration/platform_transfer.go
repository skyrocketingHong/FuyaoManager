package contentmigration

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

// TransferPlatform runs after legacy blog import and before serving requests or
// claiming jobs. Both directories survive the atomic exchange. The SQL commit
// marks the batch complete and makes the new bindings and builds visible together.
func TransferPlatform(ctx context.Context, pool *pgxpool.Pool, local, platform *content.Store) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(context.Background())
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended('fuyao:platform-content-transfer',0))"); err != nil {
		return err
	}
	rows, err := tx.Query(ctx, "SELECT site_id FROM platform_content_transfers WHERE completed_at IS NULL ORDER BY site_id FOR UPDATE")
	if err != nil {
		return err
	}
	sites, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil || len(sites) == 0 {
		return err
	}
	// Serialize with source edits and deployment authorization.
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock($1)", store.AccountLifecycleLockKey); err != nil {
		return err
	}
	platformID := content.PlatformScopeID
	live := platform.ContentRoot(platformID)
	if _, err = sourceRoot(live); err != nil {
		return err
	}
	stageRoot := filepath.Join(platform.SitesRoot, ".platform-transfer-v1")
	staged, err := content.New(stageRoot)
	if err != nil {
		return err
	}
	tree := staged.ContentRoot(platformID)
	const marker = ".platform-transfer-batch"
	token := sites[0].String()
	// An ambiguous SQL commit is resolved by the pending rows above. If the
	// previous process died between the filesystem exchange and commit, its
	// staging directory holds the untouched platform content.
	if found, readErr := os.ReadFile(filepath.Join(live, marker)); readErr == nil {
		if string(found) != token {
			return fmt.Errorf("unexpected platform transfer marker")
		}
		if _, err := sourceRoot(tree); err != nil {
			return fmt.Errorf("original platform content unavailable: %w", err)
		}
		if err := exchangeDirectories(live, tree); err != nil {
			return err
		}
	} else if !errors.Is(readErr, os.ErrNotExist) {
		return readErr
	}

	if err := prepareTransferStage(stageRoot, token); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(tree), 0750); err != nil {
		return err
	}
	if err := mergeTransferTree(ctx, live, tree); err != nil {
		return err
	}
	for _, site := range sites {
		if err := transferSite(ctx, tx, local, staged, site); err != nil {
			return fmt.Errorf("transfer site %s: %w", site, err)
		}
	}
	if err := os.WriteFile(filepath.Join(tree, marker), []byte(token), 0600); err != nil {
		return err
	}
	if err := exchangeDirectories(live, tree); err != nil {
		return fmt.Errorf("install platform content: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit platform transfer: %w", err)
	}
	return nil
}

func prepareTransferStage(root, token string) error {
	// Remove only a previously claimed temporary tree belonging to this batch.
	const ownership = ".batch"
	if err := os.Mkdir(root, 0700); err != nil {
		if !errors.Is(err, os.ErrExist) {
			return err
		}
		if _, err := sourceRoot(root); err != nil {
			return err
		}
		found, err := os.ReadFile(filepath.Join(root, ownership))
		if err != nil || string(found) != token {
			return fmt.Errorf("unrecognized transfer staging directory %s", root)
		}
		if err = os.RemoveAll(filepath.Join(root, content.PlatformScopeID.String())); err != nil {
			return err
		}
		return nil
	}
	return os.WriteFile(filepath.Join(root, ownership), []byte(token), 0600)
}

func transferSite(ctx context.Context, tx pgx.Tx, local, staged *content.Store, site uuid.UUID) error {
	root := local.ContentRoot(site)
	for _, path := range []string{filepath.Dir(root), root, filepath.Join(root, "data"), filepath.Join(root, "albums")} {
		if _, err := sourceRoot(path); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	for _, kind := range []string{"friends", "footprints"} {
		if err := mergePlatformYAML(local, staged, site, kind); err != nil {
			return fmt.Errorf("%s: %w", kind, err)
		}
	}
	if err := mergePlatformAlbums(ctx, local, staged, site); err != nil {
		return fmt.Errorf("albums: %w", err)
	}
	for _, kind := range []string{"images", "wp-content"} {
		if err := mergeTransferTree(ctx, filepath.Join(root, kind), filepath.Join(staged.ContentRoot(content.PlatformScopeID), kind)); err != nil {
			return err
		}
	}
	if err := store.TransferBlogToPlatform(ctx, tx, site); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `INSERT INTO site_content_sources(site_id) VALUES ($1)
	ON CONFLICT(site_id) DO UPDATE SET sources=EXCLUDED.sources,revision=site_content_sources.revision+1,updated_at=now()`, site)
	if err != nil {
		return err
	}
	build, err := queueLiveTransfer(ctx, tx, site)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, "UPDATE platform_content_transfers SET completed_at=$2,build_id=$3 WHERE site_id=$1", site, time.Now(), build)
	return err
}

// Rebuild the theme and parameters that are actually live. An unpublished
// theme selection must never get promoted as a side effect of migration.
func queueLiveTransfer(ctx context.Context, tx pgx.Tx, site uuid.UUID) (*uuid.UUID, error) {
	var live uuid.UUID
	err := tx.QueryRow(ctx, `SELECT r.id FROM sites s JOIN site_releases r ON r.id=s.current_release_id AND r.site_id=s.id
		JOIN site_builds b ON b.id=r.build_id WHERE s.id=$1 AND r.status='live' AND b.artifact_kind='theme_build' FOR UPDATE OF s`, site).Scan(&live)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var owner uuid.UUID
	err = tx.QueryRow(ctx, `SELECT m.user_id FROM site_memberships m JOIN users u ON u.id=m.user_id
		WHERE m.site_id=$1 AND m.role='owner' AND u.status='active' AND (u.platform_role='admin'
		OR NOT EXISTS(SELECT 1 FROM caddy_sites WHERE site_id=$1)) ORDER BY (u.platform_role='admin') DESC,m.user_id LIMIT 1`, site).Scan(&owner)
	if err != nil {
		return nil, fmt.Errorf("live theme migration needs an active site owner: %w", err)
	}
	if err = store.RequireDeliveryWriter(ctx, tx, site, owner); err != nil {
		return nil, err
	}
	id := uuid.New()
	_, err = tx.Exec(ctx, `INSERT INTO site_builds(id,site_id,requested_by,theme_row_id,theme_id,theme_version,manifest_digest,theme_config,
		site_settings,site_settings_revision,theme_selection_revision,status,content_sources,deployment_status,deployment_base,deployment_request_id)
		SELECT $1,$2,$3,b.theme_row_id,b.theme_id,b.theme_version,b.manifest_digest,b.theme_config,b.site_settings,b.site_settings_revision,
		b.theme_selection_revision,'queued',cs.sources,'waiting',r.id,$1 FROM site_releases r JOIN site_builds b ON b.id=r.build_id
		JOIN site_content_sources cs ON cs.site_id=r.site_id WHERE r.id=$4`, id, site, owner, live)
	return &id, err
}
