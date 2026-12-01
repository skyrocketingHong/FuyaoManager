CREATE TABLE blog_post_revisions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id uuid NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
    document jsonb NOT NULL,
    digest text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX blog_post_revisions_history ON blog_post_revisions(post_id, created_at DESC, id DESC);

INSERT INTO blog_post_revisions(post_id, document, digest)
SELECT id, document, digest FROM blog_posts;

CREATE FUNCTION record_blog_post_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' OR OLD.digest IS DISTINCT FROM NEW.digest THEN
        INSERT INTO blog_post_revisions(post_id, document, digest)
        VALUES (NEW.id, NEW.document, NEW.digest);
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER blog_post_revision_changed
AFTER INSERT OR UPDATE OF digest ON blog_posts
FOR EACH ROW EXECUTE FUNCTION record_blog_post_revision();

CREATE TABLE build_content_inputs (
    build_id uuid PRIMARY KEY REFERENCES site_builds(id) ON DELETE CASCADE,
    revisions jsonb NOT NULL CHECK (jsonb_typeof(revisions) = 'object')
);
