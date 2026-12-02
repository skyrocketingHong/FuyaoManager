-- A platform library can consolidate the same article imported by several sites.
-- Old management links and the original revision UUIDs remain resolvable.
CREATE TABLE blog_post_aliases (
    alias_id uuid PRIMARY KEY,
    post_id uuid NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
    legacy_path text NOT NULL,
    CHECK (alias_id <> post_id)
);
CREATE INDEX blog_post_aliases_post ON blog_post_aliases(post_id);
CREATE INDEX blog_post_aliases_path ON blog_post_aliases(legacy_path);
