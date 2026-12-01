ALTER TABLE caddy_sites
    ADD COLUMN adopted_source_key text,
    ADD COLUMN adopted_source_digest text,
    ADD CONSTRAINT caddy_origin_pair CHECK ((adopted_source_key IS NULL) = (adopted_source_digest IS NULL));
CREATE UNIQUE INDEX caddy_adopted_source_key ON caddy_sites(adopted_source_key) WHERE adopted_source_key IS NOT NULL;
