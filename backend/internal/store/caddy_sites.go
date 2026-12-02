package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
)

type CaddySite struct {
	AcquiredEntrance bool            `json:"-"`
	TakeoverState    string          `json:"takeoverState,omitempty"`
	TakeoverReason   string          `json:"takeoverReason,omitempty"`
	SiteID           uuid.UUID       `json:"siteId"`
	SourceKey        string          `json:"sourceKey"`
	Kind             string          `json:"kind"`
	Definition       json.RawMessage `json:"definition"`
	Present          bool            `json:"present"`
	SyncedAt         time.Time       `json:"syncedAt"`
}

// PublicPageSiteKind is a platform content kind backed by one real Caddy route.
const PublicPageSiteKind = "public_page"

// SyncCaddySites registers real routes without provisioning directories,
// selecting themes or changing the running Caddy configuration.
func (s *Store) SyncCaddySites(ctx context.Context, operator uuid.UUID, entries []caddyconfig.Site) (int, error) {
	if len(entries) == 0 {
		return 0, fmt.Errorf("no discoverable Caddy sites")
	}
	tx, err := s.beginAccountLifecycle(ctx, operator)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err = tx.Exec(ctx, `UPDATE caddy_sites SET present=false WHERE source_key NOT LIKE 'managed-%'`); err != nil {
		return 0, err
	}
	count := 0
	for _, entry := range entries {
		if entry.ManagedKey != "" {
			definition, err := json.Marshal(entry)
			if err != nil {
				return 0, err
			}
			if _, err = tx.Exec(ctx, `UPDATE caddy_sites SET definition=$2,synced_at=now() WHERE source_key=$1`, entry.ManagedKey, definition); err != nil {
				return 0, err
			}
			continue
		}
		definition, err := json.Marshal(entry)
		if err != nil {
			return 0, err
		}
		// An unchanged acquired source has no generated identity marker.
		tag, err := tx.Exec(ctx, `UPDATE caddy_sites c SET definition=$2,synced_at=now() FROM caddy_management m WHERE c.site_id=m.site_id AND c.adopted_source_key=$1 AND m.source_digest=c.adopted_source_digest`, entry.ID, definition)
		if err != nil {
			return 0, err
		}
		if tag.RowsAffected() > 0 {
			count++
			continue
		}
		if caddyconfig.IsPublicPageAlias(entry) {
			continue
		}
		isPublicPage := caddyconfig.IsPublicPage(entry)
		protected := false
		for _, host := range entry.Hosts {
			if strings.EqualFold(host, "manager.fuyaoskyrocket.ing") || strings.HasSuffix(strings.ToLower(host), ".manager.fuyaoskyrocket.ing") {
				protected = true
			}
		}
		if protected && !isPublicPage {
			continue
		}
		kind, visibility := string(entry.Kind), "private"
		if isPublicPage {
			kind, visibility = PublicPageSiteKind, "public"
		}
		var id uuid.UUID
		err = tx.QueryRow(ctx, `SELECT site_id FROM caddy_sites WHERE source_key=$1`, entry.ID).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			id = newUUID()
			name := strings.Join(entry.Hosts, ", ")
			if isPublicPage {
				name = "FuyaoManager · " + name
			}
			if name == "" {
				name = "Caddy " + strings.Join(entry.Listen, ", ")
			}
			if len([]rune(name)) > 200 {
				name = string([]rune(name)[:200])
			}
			if _, err = tx.Exec(ctx, `INSERT INTO sites(id,slug,visibility,provision_state) VALUES($1,$2,$3,'ready')`, id, "caddy-"+id.String(), visibility); err != nil {
				return 0, err
			}
			if _, err = tx.Exec(ctx, `INSERT INTO site_settings(site_id,name,default_locale) VALUES($1,$2,'zh-CN')`, id, name); err != nil {
				return 0, err
			}
			if _, err = tx.Exec(ctx, `INSERT INTO site_memberships(site_id,user_id,role) VALUES($1,$2,'owner')`, id, operator); err != nil {
				return 0, err
			}
		} else if err != nil {
			return 0, err
		}
		_, err = tx.Exec(ctx, `INSERT INTO caddy_sites(site_id,source_key,kind,definition) VALUES($1,$2,$3,$4)
   ON CONFLICT(source_key) DO UPDATE SET kind=EXCLUDED.kind,definition=EXCLUDED.definition,present=true,synced_at=now()`, id, entry.ID, kind, definition)
		if err != nil {
			return 0, err
		}
		count++
	}
	// Explicit synchronization retries blocked sites owned by its administrator.
	// Completed sites (including a later manual return to the original root)
	// keep their receipt and are not republished.
	if _, err = tx.Exec(ctx, `UPDATE caddy_sites c SET takeover_state='pending',takeover_reason='',takeover_build_id=NULL
		FROM site_memberships m WHERE c.site_id=m.site_id AND m.user_id=$1 AND m.role='owner' AND c.present AND c.takeover_state='blocked'`, operator); err != nil {
		return 0, err
	}
	if err = commitAudited(ctx, tx, operator, operator, "syncCaddySites"); err != nil {
		return 0, err
	}
	return count, nil
}
func (s *Store) GetCaddySite(ctx context.Context, id, user uuid.UUID) (CaddySite, error) {
	var item CaddySite
	err := s.Pool.QueryRow(ctx, `SELECT c.site_id,c.source_key,c.kind,c.definition,c.present,c.synced_at,c.takeover_state,c.takeover_reason,c.adopted_source_key IS NOT NULL
 FROM caddy_sites c JOIN site_memberships m ON m.site_id=c.site_id WHERE c.site_id=$1 AND m.user_id=$2`, id, user).Scan(&item.SiteID, &item.SourceKey, &item.Kind, &item.Definition, &item.Present, &item.SyncedAt, &item.TakeoverState, &item.TakeoverReason, &item.AcquiredEntrance)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return item, err
}
