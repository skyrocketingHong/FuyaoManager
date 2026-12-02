ALTER TABLE caddy_sites
    ADD COLUMN takeover_state text NOT NULL DEFAULT 'pending' CHECK (takeover_state IN ('pending','blocked','complete')),
    ADD COLUMN takeover_reason text NOT NULL DEFAULT '',
    ADD COLUMN takeover_build_id uuid REFERENCES site_builds(id) ON DELETE SET NULL;
