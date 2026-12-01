CREATE TABLE theme_package_removals (
    id uuid PRIMARY KEY,
    theme_id text NOT NULL,
    version text NOT NULL,
    package_path text NOT NULL UNIQUE
);
