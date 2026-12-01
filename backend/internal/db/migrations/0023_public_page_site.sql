ALTER TABLE caddy_sites DROP CONSTRAINT caddy_sites_kind_check;
ALTER TABLE caddy_sites ADD CONSTRAINT caddy_sites_kind_check
    CHECK (kind IN ('static', 'redirect', 'reverse_proxy', 'unsupported', 'public_page'));

CREATE UNIQUE INDEX caddy_sites_one_public_page
    ON caddy_sites (kind) WHERE kind = 'public_page';
