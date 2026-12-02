package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
)

// TransferBlogToPlatform is part of the caller's first-update transaction.
// A unique article changes scope in place. For an identical duplicate we
// keep its old identifiers and all revisions attached to the platform copy.
// Frozen build inputs stay byte-for-byte historical.
func TransferBlogToPlatform(ctx context.Context, tx pgx.Tx, site uuid.UUID) error {
	platform := content.PlatformScopeID
	if site == platform || site == uuid.Nil {
		return fmt.Errorf("expected a site blog scope")
	}
	if _, err := tx.Exec(ctx, `INSERT INTO blog_scopes(scope_id) VALUES($1),($2) ON CONFLICT DO NOTHING`, platform, site); err != nil {
		return err
	}
	for _, scope := range []uuid.UUID{platform, site} {
		if err := lockBlogScope(ctx, tx, scope); err != nil {
			return err
		}
	}
	// Media uploads insert directly, without the article scope lock.
	if _, err := tx.Exec(ctx, `LOCK TABLE post_media IN SHARE ROW EXCLUSIVE MODE`); err != nil {
		return err
	}
	checks := []struct{ kind, query string }{
		{"category", `SELECT s.slug FROM blog_categories s JOIN blog_categories p ON p.scope_id=$2
			AND (p.slug=s.slug OR p.publication_path=s.publication_path OR
				(p.aliases || ARRAY[p.slug,p.title]) && (s.aliases || ARRAY[s.slug,s.title]))
			WHERE s.scope_id=$1 AND (s.slug,s.publication_path,s.title,s.original)
				IS DISTINCT FROM (p.slug,p.publication_path,p.title,p.original)
			ORDER BY s.slug LIMIT 1`},
		{"article", `SELECT s.slug FROM blog_posts s JOIN blog_posts p ON p.scope_id=$2
			AND (p.slug=s.slug OR p.legacy_path=s.legacy_path OR EXISTS
				(SELECT 1 FROM blog_post_aliases a WHERE a.post_id=p.id AND a.legacy_path=s.legacy_path))
			WHERE s.scope_id=$1 AND (s.slug <> p.slug OR s.original <> p.original OR
				(s.document - ARRAY['id','path','digest']) <> (p.document - ARRAY['id','path','digest']))
			ORDER BY s.slug LIMIT 1`},
		{"media", `SELECT s.path FROM post_media s JOIN post_media p ON p.scope_id=$2 AND p.path=s.path
			WHERE s.scope_id=$1 AND (s.mime_type,s.digest,s.content) IS DISTINCT FROM
				(p.mime_type,p.digest,p.content) ORDER BY s.path LIMIT 1`},
	}
	for _, check := range checks {
		var key string
		err := tx.QueryRow(ctx, check.query, site, platform).Scan(&key)
		if err == nil {
			return fmt.Errorf("%s conflict at %q: %w", check.kind, key, content.ErrExists)
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
	}
	if err := transferVocabulary(ctx, tx, site); err != nil {
		return err
	}
	for _, stmt := range []string{
		`INSERT INTO blog_categories(scope_id,slug,publication_path,title,aliases,original,digest)
			SELECT $2,slug,publication_path,title,aliases,original,digest FROM blog_categories WHERE scope_id=$1
			ON CONFLICT(scope_id,slug) DO UPDATE SET aliases=ARRAY(
				SELECT DISTINCT alias FROM unnest(blog_categories.aliases || EXCLUDED.aliases) AS alias ORDER BY alias)`,
		`DELETE FROM blog_categories WHERE scope_id=$1 AND scope_id<>$2`,
		`INSERT INTO blog_post_aliases(alias_id,post_id,legacy_path)
			SELECT s.id,p.id,s.legacy_path FROM blog_posts s JOIN blog_posts p ON p.slug=s.slug AND p.scope_id=$2
			WHERE s.scope_id=$1`,
		`UPDATE blog_post_revisions r SET post_id=p.id FROM blog_posts s JOIN blog_posts p ON p.slug=s.slug
			WHERE r.post_id=s.id AND s.scope_id=$1 AND p.scope_id=$2`,
		`DELETE FROM blog_posts s USING blog_posts p WHERE s.scope_id=$1 AND p.scope_id=$2 AND s.slug=p.slug`,
		`UPDATE blog_posts SET scope_id=$2 WHERE scope_id=$1`,
		`DELETE FROM post_media s USING post_media p WHERE s.scope_id=$1 AND p.scope_id=$2 AND s.path=p.path`,
		`UPDATE post_media SET scope_id=$2 WHERE scope_id=$1`,
	} {
		if _, err := tx.Exec(ctx, stmt, site, platform); err != nil {
			return err
		}
	}
	return nil
}

func transferVocabulary(ctx context.Context, tx pgx.Tx, site uuid.UUID) error {
	var raw []byte
	err := tx.QueryRow(ctx, `SELECT document FROM blog_vocabulary WHERE scope_id=$1`, site).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	var source content.PostVocabulary
	if err := json.Unmarshal(raw, &source); err != nil {
		return err
	}
	if err := source.Validate(); err != nil {
		return err
	}
	if len(source.Categories) > 0 {
		return fmt.Errorf("unmigrated blog category vocabulary in site %s", site)
	}
	if err := addBlogTags(ctx, tx, content.PlatformScopeID, source.Tags); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `DELETE FROM blog_vocabulary WHERE scope_id=$1`, site)
	return err
}
