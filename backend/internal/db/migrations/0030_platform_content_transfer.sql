-- Jobs admitted by the previous binary still target the pre-transfer scopes.
-- Keep the previous schema usable until its build and album queues drain.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM site_builds WHERE status IN ('queued', 'running') OR deployment_status IN ('waiting','publishing'))
       OR EXISTS (SELECT 1 FROM site_media_tasks WHERE status IN ('queued','running'))
       OR EXISTS (SELECT 1 FROM site_releases WHERE status='publishing') THEN
        RAISE EXCEPTION 'Complete or cancel pending builds, publications and album jobs using the previous application before migrating platform content.';
    END IF;
END
$$;
-- Preserve pre-upgrade bindings until both SQL and file content have been imported.
INSERT INTO site_content_sources(site_id) SELECT id FROM sites ON CONFLICT DO NOTHING;
ALTER TABLE site_content_sources ALTER COLUMN sources SET DEFAULT '{"posts":"platform","albums":"platform","footprints":"platform","friends":"platform"}';

CREATE TABLE platform_content_transfers (
    site_id uuid PRIMARY KEY REFERENCES sites(id) ON DELETE CASCADE,
    completed_at timestamptz,
    build_id uuid REFERENCES site_builds(id) ON DELETE SET NULL
);
INSERT INTO platform_content_transfers(site_id) SELECT id FROM sites;
