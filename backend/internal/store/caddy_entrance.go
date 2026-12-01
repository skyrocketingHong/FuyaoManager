package store

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
)

// AttachCaddyEntrance initializes a disabled entrance for an existing site.
// Retrying after a lost response reuses the same site and root revision.
func (s *Store) AttachCaddyEntrance(ctx context.Context, actor, id uuid.UUID, kind string, inspect func(string, string) (caddymanage.Result, error)) error {
	key := caddymanage.ManagedSiteKey(kind, id.String())
	if key == "" {
		return ErrConflict
	}
	tx, err := s.beginAccountLifecycle(ctx, actor)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err = AcquireSitePublishLock(ctx, tx, id); err != nil {
		return err
	}
	var role, provision, existing string
	var live, hasManagement bool
	var existingKind string
	err = tx.QueryRow(ctx, `SELECT m.role,si.provision_state,si.current_release_id IS NOT NULL,COALESCE((SELECT source_key FROM caddy_sites WHERE site_id=si.id),''),COALESCE((SELECT kind FROM caddy_sites WHERE site_id=si.id),''),EXISTS(SELECT 1 FROM caddy_management WHERE site_id=si.id)
	FROM sites si JOIN site_memberships m ON m.site_id=si.id WHERE si.id=$1 AND m.user_id=$2 FOR UPDATE OF si,m`, id, actor).Scan(&role, &provision, &live, &existing, &existingKind, &hasManagement)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if role != "owner" {
		return ErrOperatorForbidden
	}
	if existing == key {
		return nil
	}
	if hasManagement || (existing != "" && (!caddyconfig.ValidDiscoveryKey(existing) || kind != existingKind)) || provision != "ready" || live {
		return ErrConflict
	}
	result, err := inspect(key, existing)
	if err != nil {
		return err
	}
	if result.Drifted || result.RuntimeUncertain || result.RootRevisionID == "" || !result.Adopted || (result.Settings.Entrance != nil) != (existing != "") {
		return ErrConflict
	}
	settings, err := json.Marshal(result.Settings)
	if err != nil {
		return err
	}
	if existing != "" {
		_, err = tx.Exec(ctx, `UPDATE caddy_sites SET source_key=$2,adopted_source_key=$3,adopted_source_digest=$4 WHERE site_id=$1`, id, key, existing, result.SourceDigest)
	} else {
		_, err = tx.Exec(ctx, `INSERT INTO caddy_sites(site_id,source_key,kind,definition) VALUES($1,$2,$3,'{}')`, id, key, kind)
	}
	if err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO caddy_management(site_id,revision,applied_revision,source_digest,settings,root_revision_id) VALUES($1,1,1,$2,$3,$4)`, id, result.SourceDigest, settings, result.RootRevisionID); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO caddy_configuration_revisions(site_id,revision,settings,status,root_revision_id) VALUES($1,1,$2,'applied',$3)`, id, settings, result.RootRevisionID); err != nil {
		return err
	}
	event := AuditEvent{ActorID: &actor, SiteID: &id, ResourceID: id.String(), Operation: "attachCaddyEntrance", Status: 200}
	request := AuditRequestFrom(ctx)
	if request != nil {
		event = request.Event
		event.SiteID = &id
		event.ResourceID = id.String()
	}
	if err = appendAudit(ctx, tx, event); err != nil {
		return err
	}
	if err = tx.Commit(ctx); err == nil && request != nil {
		request.Committed = true
	}
	return err
}
