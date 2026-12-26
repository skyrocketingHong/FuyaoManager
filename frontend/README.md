**English** | [简体中文](./README_ZH.md)

# FuyaoManager frontend

The React, TypeScript and Ant Design console manages platform content, site workspaces, users, audit history and application updates. Pages live in `src/pages/`, one directory per route path (`src/pages/sites/[siteId]/` for the site workspace, `src/pages/content/` for pages shared by `/content/*` and `/sites/:siteId/*`); page-private controls, logic and styles stay next to their page, while `src/components/` and `src/lib/` hold cross-page code.

Administrators validate and apply delegated Caddy app settings at `/caddy` and inspect resources and storage at `/server`. See [Caddy integration](../docs/CADDY_INTEGRATION.md) and [updater cleanup](../docs/CI_UPDATES.md#remove-old-images-and-manager-releases) for setup and protection rules. See the [UI guide](../docs/ADMIN_UI_GUIDE.md) and [component reference](../docs/UI_REFERENCE.md) for layout, behavior and fallbacks.

Platform administrators use `/services/apple-watch-challenge-radar` to deploy the staged Radar image, manage the container, and capture runtime or deployment logs. Open a published calendar file to browse challenge dates and details, inspect the ICS source, or download the file.

Shared panels, tables, tags, action buttons, loading and version capsules, top-bar slots, tabs, anchored overlays and reorder controls live in [`manager-ui`](../packages/manager-ui/README.md). The console supplies translations, Kubai icon motion and layout presets, and imports Ant Design 6 primitives directly from `antd`.

Run `npm run frontend:install` from the repository root on a fresh checkout or after dependency changes. It installs the package dependencies, runs `ui:check` to build the package and verify the manifest and public aurora scripts, then installs the console dependencies. The console uses `file:../packages/manager-ui/dist/manager-ui-<version>.tgz`. Keep this generated archive out of Git.

After editing shared UI source, run `npm run ui:sync -- --bump` to advance the package patch version and update the console manifest and public scripts. Run `npm run frontend:install` again to pick up the new version. After verification on `main`, [CI](../docs/CI_UPDATES.md) publishes new versions as separate GitHub Releases tagged `manager-ui-vY.M.P`. External projects can download the tarball and verify it against `SHA256SUMS`.

Development and verification commands run from the repository root.

```bash
npm run frontend:install
npm run frontend:check
npm --prefix frontend test -- --maxWorkers=2
npm run frontend:build
npm run api:generate
npm run api:check
npm run api:lint
npm run ui:test
npm run ui:check
npm run frontend:dev
```

The console loads the seasonal decoration pack from `/decorations/` after sign-in. The versioned npm archive in `frontend/vendor/` supplies the fallback, so frontend builds need no checkout of the decoration project. The first use of the merged pack starts from its default presets and stores schedule edits separately from other appearance preferences.

The development server proxies `/api` and `/decorations/` to the local backend. Setup and authentication are documented in the [project README](../README.md). `src/lib/api/schema.d.ts` is generated from `contracts/openapi/openapi.yaml`. Test suites live under `tests/` at the repository root and mirror `src/`. [Tests README](../tests/README.md)
