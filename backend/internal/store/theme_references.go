package store

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
)

type ThemeVersionReference struct {
	Kind          string     `json:"kind"`
	ID            *uuid.UUID `json:"id,omitempty"`
	SiteID        *uuid.UUID `json:"siteId,omitempty"`
	SiteName      string     `json:"siteName,omitempty"`
	CanOpen       *bool      `json:"canOpen,omitempty"`
	Status        string     `json:"status,omitempty"`
	ArtifactState string     `json:"artifactState,omitempty"`
	ThemeID       string     `json:"themeId,omitempty"`
	Version       string     `json:"version,omitempty"`
}

type ThemeInUseError struct {
	References []ThemeVersionReference
}

func (e *ThemeInUseError) Error() string { return ErrThemeInUse.Error() }
func (e *ThemeInUseError) Unwrap() error { return ErrThemeInUse }

func (s *Store) ThemeVersionReferences(ctx context.Context, id, actorID, platformThemeID uuid.UUID, packagePath func(model.Theme) (string, error)) ([]ThemeVersionReference, error) {
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(context.WithoutCancel(ctx))
	theme, err := scanThemeRow(tx.QueryRow(ctx, `SELECT `+themeColumns+` FROM themes WHERE id = $1`, id).Scan)
	if err != nil {
		return nil, err
	}
	refs, _, err := checkThemeVersionReferences(ctx, tx, theme, actorID, platformThemeID, packagePath)
	return refs, err
}

func checkThemeVersionReferences(ctx context.Context, tx pgx.Tx, theme model.Theme, actorID, platformThemeID uuid.UUID, packagePath func(model.Theme) (string, error)) ([]ThemeVersionReference, string, error) {
	var checkout string
	var packageErr error
	if packagePath != nil {
		checkout, packageErr = packagePath(theme)
	}
	rows, err := tx.Query(ctx, `
		WITH builds AS (
			SELECT id, site_id, status, artifact_state FROM site_builds WHERE theme_row_id = $1
		), refs(kind, id, site_id, status, artifact_state, theme_id, version) AS (
			SELECT 'site_selection', site_id, site_id, '', '', '', ''
			FROM site_theme_selections WHERE theme_id = $1
			UNION ALL
			SELECT 'build', id, site_id, status, artifact_state, '', '' FROM builds
			UNION ALL
			SELECT 'release', r.id, r.site_id, r.status, r.artifact_state, '', ''
			FROM site_releases r JOIN builds b ON b.id = r.build_id
			UNION ALL
			SELECT 'media_task', m.id, c.site_id, m.status, '', '', ''
			FROM site_media_tasks m JOIN content_scopes c ON c.id = m.site_id
			WHERE m.theme_id = $1 AND m.status IN ('queued', 'running')
			UNION ALL
			SELECT 'shared_package', id, NULL, '', '', theme_id, version
			FROM themes WHERE id <> $1 AND $3 <> '' AND (
				source_path = $3 OR starts_with(source_path, $3 || '/') OR
				starts_with($3, rtrim(source_path, '/') || '/'))
		)
		SELECT ref.kind, ref.id, ref.site_id, COALESCE(ss.name, ''), ref.status,
			ref.artifact_state, ref.theme_id, ref.version, m.user_id IS NOT NULL
		FROM refs ref
		LEFT JOIN site_memberships m ON m.site_id = ref.site_id AND m.user_id = $2
		LEFT JOIN site_settings ss ON ss.site_id = m.site_id
		ORDER BY ref.kind, ref.site_id, ref.id`, theme.ID, actorID, checkout)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()
	refs := make([]ThemeVersionReference, 0)
	if theme.ID == platformThemeID {
		refs = append(refs, ThemeVersionReference{Kind: "platform_media_setting", ID: &theme.ID})
	}
	for rows.Next() {
		var ref ThemeVersionReference
		var canOpen bool
		if err := rows.Scan(&ref.Kind, &ref.ID, &ref.SiteID, &ref.SiteName, &ref.Status,
			&ref.ArtifactState, &ref.ThemeID, &ref.Version, &canOpen); err != nil {
			return nil, "", err
		}
		if ref.SiteID != nil {
			ref.CanOpen = new(canOpen)
			if !canOpen {
				ref = ThemeVersionReference{Kind: ref.Kind, CanOpen: ref.CanOpen}
			}
		}
		refs = append(refs, ref)
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}
	if len(refs) == 0 && packageErr != nil {
		return nil, "", packageErr
	}
	return refs, checkout, nil
}
