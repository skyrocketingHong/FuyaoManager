**English** | [简体中文](./README_ZH.md)

# FuyaoManager frontend

The React, TypeScript and Ant Design console manages platform content, site workspaces, users, audit history and application updates. Pages live in `src/pages/`, one directory per route path (`src/pages/sites/[siteId]/` for the site workspace, `src/pages/content/` for pages shared by `/content/*` and `/sites/:siteId/*`); page-private controls, logic and styles stay next to their page, while `src/components/` and `src/lib/` hold cross-page code.

Platform administrators use `/services/apple-watch-challenge-radar` to deploy the staged Radar image, manage the container, and capture runtime or deployment logs. Open a published calendar file to browse challenge dates and details, inspect the ICS source, or download the file.

From the repository root:

```bash
npm --prefix frontend install
npm run frontend:dev
npm run frontend:check
npm --prefix frontend test -- --maxWorkers=2
npm run frontend:build
npm run api:generate
npm run api:check
```

The console installs FuyaoDecorations from the versioned npm archive in `frontend/vendor/`. The package supplies the artwork, renderer, presets and schedule matching. FuyaoManager owns the settings UI, local preferences and session controls. The archive is part of the repository, so the frontend build needs no checkout of the decoration project.

The development server proxies `/api` to the local backend. Setup and authentication are documented in the [project README](../README.md). `src/lib/api/schema.d.ts` is generated from `contracts/openapi/openapi.yaml`. Test suites live under `tests/` at the repository root and mirror `src/`; see the [tests README](../tests/README.md).
