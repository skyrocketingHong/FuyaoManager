ALTER TABLE site_builds
    ALTER COLUMN theme_row_id DROP NOT NULL,
    ADD COLUMN artifact_kind text NOT NULL DEFAULT 'theme_build',
    ADD COLUMN static_spa_fallback boolean NOT NULL DEFAULT false,
    ADD COLUMN content_target jsonb,
    ADD COLUMN deployment_request_id uuid,
    ADD COLUMN deployment_request jsonb,
    ADD COLUMN deployment_base uuid,
    ADD COLUMN deployment_status text CHECK (deployment_status IN ('waiting','publishing','live','failed','interrupted')),
    ADD COLUMN deployment_release_id uuid,
    ADD CHECK ((artifact_kind = 'theme_build' AND theme_row_id IS NOT NULL)
            OR (artifact_kind = 'static_package' AND theme_row_id IS NULL AND theme_id = '' AND theme_version = ''));
CREATE UNIQUE INDEX site_build_deployment_request ON site_builds (site_id, deployment_request_id)
    WHERE deployment_request_id IS NOT NULL;
CREATE INDEX pending_site_deployments ON site_builds (created_at) WHERE deployment_status IN ('waiting','publishing');
