package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
)

type PostRevisionSummary struct {
	ID        uuid.UUID `json:"id"`
	CreatedAt time.Time `json:"createdAt"`
	Title     string    `json:"title"`
}

func (s *BlogStore) ListPostRevisions(ctx context.Context, scope, postID uuid.UUID) ([]PostRevisionSummary, error) {
	rows, err := s.pool.Query(ctx, `SELECT r.id, r.created_at, COALESCE(r.document->>'title','')
		FROM blog_post_revisions r JOIN blog_posts p ON p.id=r.post_id
		WHERE p.scope_id=$1 AND p.id=$2 ORDER BY r.created_at DESC, r.id DESC LIMIT 100`, scope, postID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[PostRevisionSummary])
}

func (s *BlogStore) GetPostRevision(ctx context.Context, scope, postID, revisionID uuid.UUID) (content.Post, error) {
	var data []byte
	var digest string
	err := s.pool.QueryRow(ctx, `SELECT r.document, r.digest FROM blog_post_revisions r
		JOIN blog_posts p ON p.id=r.post_id WHERE p.scope_id=$1 AND p.id=$2 AND r.id=$3`, scope, postID, revisionID).Scan(&data, &digest)
	if errors.Is(err, pgx.ErrNoRows) {
		return content.Post{}, content.ErrNotFound
	}
	if err != nil {
		return content.Post{}, err
	}
	return decodeBlogPost(data, digest)
}

// ContentInputs describes the editable inputs at materialization time. Posts
// lists only articles eligible for the theme to publish, by stable post ID.
type ContentInputs struct {
	// Only used while resolving trip links, never stored in revision receipts.
	PublishedPosts map[string]content.TripArticle `json:"-"`
	Collections    map[string]string              `json:"collections"`
	Posts          map[string]string              `json:"posts"`
}

func (s *Store) RecordBuildContentInputs(ctx context.Context, buildID uuid.UUID, inputs ContentInputs) error {
	data, err := json.Marshal(inputs)
	if err != nil {
		return err
	}
	_, err = s.Pool.Exec(ctx, `INSERT INTO build_content_inputs(build_id,revisions) VALUES($1,$2)
		ON CONFLICT (build_id) DO UPDATE SET revisions=EXCLUDED.revisions`, buildID, data)
	return err
}

func (s *Store) LiveContentInputs(ctx context.Context, siteID, actor uuid.UUID) (uuid.UUID, ContentSources, *ContentInputs, error) {
	var releaseID uuid.UUID
	var sourcesData, inputsData []byte
	err := s.Pool.QueryRow(ctx, `SELECT r.id, b.content_sources, bi.revisions
		FROM sites s JOIN site_memberships m ON m.site_id=s.id
		JOIN site_releases r ON r.site_id=s.id AND r.id=s.current_release_id AND r.status='live'
		LEFT JOIN site_builds b ON b.id=r.build_id AND b.site_id=s.id
		LEFT JOIN build_content_inputs bi ON bi.build_id=b.id
		WHERE s.id=$1 AND m.user_id=$2`, siteID, actor).Scan(&releaseID, &sourcesData, &inputsData)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ContentSources{}, nil, nil
	}
	if err != nil || len(inputsData) == 0 {
		return releaseID, ContentSources{}, nil, err
	}
	var sources ContentSources
	if err := json.Unmarshal(sourcesData, &sources); err != nil {
		return releaseID, sources, nil, err
	}
	var inputs ContentInputs
	if err := json.Unmarshal(inputsData, &inputs); err != nil {
		return releaseID, sources, nil, err
	}
	return releaseID, sources, &inputs, nil
}

func (s *BlogStore) PostCollectionDigest(ctx context.Context, scope uuid.UUID) (string, error) {
	return postCollectionDigest(ctx, s.pool, scope)
}

type contentDigestReader interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

func postCollectionDigest(ctx context.Context, reader contentDigestReader, scope uuid.UUID) (string, error) {
	rows, err := reader.Query(ctx, `SELECT kind, key, digest FROM (
		SELECT 'post' AS kind, id::text AS key, digest FROM blog_posts WHERE scope_id=$1
		UNION ALL SELECT 'category', slug, digest FROM blog_categories WHERE scope_id=$1
		UNION ALL SELECT 'vocabulary', '', digest FROM blog_vocabulary WHERE scope_id=$1
		) entries ORDER BY kind, key`, scope)
	if err != nil {
		return "", err
	}
	values, err := pgx.CollectRows(rows, pgx.RowToStructByPos[struct{ Kind, Key, Digest string }])
	if err != nil {
		return "", err
	}
	data, err := json.Marshal(values)
	if err != nil {
		return "", err
	}
	return content.Digest(data), nil
}
