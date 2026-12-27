<p align="center">
  English | <a href="README_ZH.md">简体中文</a>
</p>

<p align="center">
  <img src="frontend/public/favicon.svg" alt="FuyaoManager icon" width="88">
</p>

<h1 align="center">FuyaoManager</h1>

<p align="center">
  Self-hosted site and content management platform for static websites.
</p>

<p align="center">
  <a href="https://github.com/skyrocketingHong/FuyaoManager/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/skyrocketingHong/FuyaoManager/ci.yml?branch=main&amp;label=CI" alt="CI status"></a>
  <img src="https://img.shields.io/badge/Go-1.27-00ADD8?logo=go&amp;logoColor=white" alt="Go 1.27">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&amp;logoColor=000000" alt="React 19">
  <img src="https://img.shields.io/badge/Ant_Design-6-1677ff?logo=antdesign&amp;logoColor=white" alt="Ant Design 6">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-blue" alt="AGPL-3.0-only license"></a>
</p>

FuyaoManager is a self-hosted platform for managing content, static-site builds, and publishing from one console. You can write blog posts, organize photo albums, maintain travel footprints and friend links, build sites with external themes, preview changes privately, publish or roll back releases, and manage the Caddy reverse proxy alongside application updates.

Themes are external projects connected through versioned contracts. The first theme is [FuyaoHomepage](https://github.com/skyrocketingHong/FuyaoHomepage) (`fuyao-homepage`), while FuyaoManager itself runs and starts cleanly without any theme installed.

## Features

- **Shared platform content and per-site workspaces**: Manage blogs, albums, travel footprints, and friend links in a shared platform library or keep separate content per site. Blog posts support Markdown preview, generated tables of contents, categories, tags, and managed media; albums extract EXIF metadata and generate thumbnails automatically.
- **Photo privacy and trips**. Upload several photos, choose what location information to publish and link saved places to photos and articles. Site owners manage contribution channels in site settings. See [content workspaces](docs/CONTENT_WORKSPACES.md).
- **Private challenge calendar**. Administrators can search existing Apple Watch Challenge Radar feeds and browse each month in the console. This view adds no public route.
- **External theme registry and isolated builds**: Register local themes from the server or install trusted GitHub theme repositories from the console. Each build freezes a snapshot of the selected content and runs inside a task-private copy without modifying the registered theme source.
- **Private previews, publishing, and rollback**: Spin up a temporary token-gated preview for any completed build before going live. Releases are immutable and switched atomically; you can roll back to previous releases or clean up unneeded build outputs at any time.
- **Managed Caddy routing and site takeover**: Render and apply Caddy configuration from platform state to control public or private site access. Existing static sites on the server can be brought under management while keeping their routing rules, with optional daily Cloudflare traffic snapshots.
- **Passkey sign-in, permissions, and audit logs**: Everyday sign-in uses passkeys (WebAuthn), while one-time CLI codes handle initial admin setup and account recovery. Administrators manage user accounts, per-site memberships, session and passkey revocation, and searchable operation logs.
- **CI bundles and web-based updates**: GitHub Actions publishes verified Linux application bundles, and an independent systemd updater handles server-side downloads, integrity checks, release channels, version pinning, and automatic rollback on startup failure.
- **Caddy application settings** use forms generated from delegated schemas or native JSON. Validate changes, compare them with active values, verify the runtime and restore prior settings.
- **Server resources and cleanup** show system, process, storage and network measurements. Administrators can remove approved idle Docker images and old packages while protecting active and rollback versions.
- **Companion service management**: Deploy operator-staged Docker images, start or stop services, inspect recent logs, and preview published calendar files for integrated companion services such as Apple Watch Challenge Radar.
- **Web console**: Built with React 19 and Ant Design 6, supporting English and Simplified Chinese, light and dark themes, a collapsible grouped sidebar, and browser-saved display, time zone, and date-format preferences.

### Site liquid glass

Under Sites → Deployments → Theme, choose a Fuyao Homepage version with glass support. Adjust light and dark tint, blur, highlights and shadows independently, and configure refraction, adaptation and card corners. Presets preserve tint color, strength, adaptation and shape. Drag the sample card or move it with the arrow keys. Press Home to reset its position. Local images and videos stay in the browser.

Visual controls and JSON share a draft. Changes update the local sample immediately. Choose Original to compare against saved settings, then Save and build preview to check the full site. Publishing remains a separate action. Older themes keep their existing forms or JSON.

The reviewed renderer ships in `frontend/src/lib/themes/glass/`. Maintainers can run `node scripts/sync-glass.mjs ../FuyaoHomepage/site` at the repository root to sync a reviewed checkout and `node scripts/sync-glass.mjs --check` to verify local hashes. Regular builds require no theme checkout. The renderer adapts [Glasswork](https://github.com/kubai087/glasswork) by Kubai087 under the [MIT license](frontend/public/licenses/glasswork.txt).

## Tech Stack

| Layer | Choice |
| :---- | :----- |
| Backend | Go 1.27, PostgreSQL 18 (`pgx`), JSON Schema draft 2020-12 |
| Console | TypeScript, React 19, Vite 8, Ant Design 6, Kubai Line icons, Simple Icons |
| Contracts | OpenAPI 3.2.1 (management API), JSON Schema (theme contracts) |
| Reverse proxy | Caddy (site sources and native app settings) |

## Requirements

- Go 1.27 or later
- Node.js 22.13 or later (for building the console and running album indexing)
- PostgreSQL 18 (local or remote; schema migrations are applied via CLI)
- Optional: a compatible theme checkout such as [FuyaoHomepage](https://github.com/skyrocketingHong/FuyaoHomepage) with dependencies installed (the platform starts with an empty theme catalog if none is registered)

## Quick Start

1. From the repository root, build the shared UI package and the console.

```bash
npm run frontend:install
npm run api:generate
npm run frontend:build
```

2. Prepare the backend, run migrations, create the first administrator, and start the server:

```bash
cd backend
npm --prefix album-indexer ci --ignore-scripts
export FUYAO_ADMIN_DATABASE_URL='postgres://fuyao:password@127.0.0.1:5432/fuyao_admin?sslmode=disable'
go run ./cmd/fuyao-admin migrate
go run ./cmd/fuyao-admin init-admin --username admin --display-name Admin
go run ./cmd/fuyao-admin serve
```

3. For local frontend development, run the Vite dev server in another terminal (it proxies `/api` to `127.0.0.1:8787`):

```bash
npm run frontend:dev
```

4. Open the console, redeem the one-time code printed by `init-admin`, and bind a passkey to finish sign-in.

5. If you want to build sites right away, register a local theme:

```bash
cd backend
go run ./cmd/fuyao-admin register-theme \
  --db "$FUYAO_ADMIN_DATABASE_URL" \
  --contracts ../contracts/theme \
  --root /path/to/FuyaoHomepage/site
```

## Common Commands

Run frontend and API contract commands from the repository root:

| Command | Purpose |
| :------ | :------ |
| `npm run version:show` / `version:check` / `version:sync` | Show, verify or regenerate the console and backend versions |
| `npm run build:bump` / `npm run version:set -- Y.M.P` | Record one Beta batch or promote the final Beta to a release |
| `npm run frontend:install` | Install shared UI dependencies, build and check `manager-ui`, then install the console dependencies |
| `npm run frontend:dev` | Start the Vite dev server (port 5174, proxying `/api` to the backend) |
| `npm run frontend:build` | Run TypeScript type checking and build the production console |
| `npm run frontend:check` / `frontend:test` | Run TypeScript checks / Vitest suites |
| `npm run api:generate` / `api:check` / `api:lint` | Generate TypeScript API types, check contract drift, and lint OpenAPI |

Run backend CLI commands from `backend/` (or using the built `fuyao-admin` binary):

| Command | Purpose |
| :------ | :------ |
| `fuyao-admin migrate` | Apply all database migrations |
| `fuyao-admin serve` | Start the management API (and serve the console when `FUYAO_ADMIN_UI_DIR` is set) |
| `fuyao-admin init-admin` | Create the initial admin account and print a one-time setup code |
| `fuyao-admin login-code` | Issue a one-time recovery or verification code for an existing account |
| `fuyao-admin revoke-sessions` | Revoke active sessions for a user |
| `fuyao-admin register-theme` | Validate and register or refresh a local theme |
| `fuyao-admin validate-theme` | Check a theme directory against the theme contracts |

For backend and frontend test instructions, see [backend/README.md](./backend/README.md) and [tests/README.md](./tests/README.md).

## Architecture

```mermaid
flowchart LR
  Console["Console (React + Ant Design)"] -->|/api| API["Go Management API"]
  API --> DB["PostgreSQL: Posts, Sites, Releases"]
  API --> Store["Content Store: Albums, Places, Friends, Config"]
  API --> Builder["Build Runner & Album Indexer"]
  Builder --> Preview["Private Preview (Token-gated)"]
  Builder --> Releases["Immutable Releases & Live Pointer"]
  API --> Edge["Managed Caddy Edge"]
```

- **Contracts**: `contracts/openapi/openapi.yaml` defines the management HTTP API, and `contracts/theme/` defines the theme manifest, build-input, and release JSON Schemas shared by the platform and external themes.
- **Content and builds**: Blog posts, taxonomy, and post media are stored in PostgreSQL, while albums, places, friend links, and site settings live in file-backed stores. Every build freezes its chosen content sources before running the theme, and preview and publishing always read from that frozen output.
- **Updates and serving**: Application updates are managed independently by the deployment updater, while each site's live release pointer controls which static build is served.

## Project Structure

```text
FuyaoManager/
├── backend/       # Go management API, CLI, PostgreSQL storage, album indexer, and Go tests
├── frontend/      # React + TypeScript + Ant Design console
├── packages/manager-ui/  # Shared UI source and build tools for the standalone npm package
├── contracts/     # OpenAPI and theme JSON Schema contracts
├── deploy/        # systemd, environment samples, public page, and Caddy deployment templates
├── docs/          # Administration, content workspaces, Caddy, CI update, and UI guides
├── scripts/       # Repository maintenance and version synchronization scripts
└── tests/         # Frontend test suites mirroring frontend/src and shared test fixtures
```

## Deployment

Server deployment templates—including systemd units, environment examples, the public entrance static page, and Caddy helper scripts—live in [deploy/fuyao-admin/](./deploy/fuyao-admin/). Production deployments consume verified CI release bundles and support serving a public static notice page externally while exposing the management console over a private network such as Tailscale on the same HTTPS hostname.

## Documentation

| Document | Contents |
| :------- | :------- |
| [CONFIGURATION.md](./CONFIGURATION.md) | Environment variables and runtime configuration |
| [CHANGELOG.md](./CHANGELOG.md) | Release history |
| [docs/CONTENT_WORKSPACES.md](./docs/CONTENT_WORKSPACES.md) | Platform content library, per-site sources, and publishing workflow |
| [docs/ADMINISTRATION.md](./docs/ADMINISTRATION.md) | User accounts, permissions, audit logs, preferences, integrations, and GitHub themes |
| [docs/CADDY_INTEGRATION.md](./docs/CADDY_INTEGRATION.md) | Managed Caddy sites, takeover rules, and preview entry |
| [docs/CI_UPDATES.md](./docs/CI_UPDATES.md) | CI release bundles and server-side application updates |
| [docs/ADMIN_UI_GUIDE.md](./docs/ADMIN_UI_GUIDE.md) | Shared console UI and interaction guidelines |
| [docs/UI_REFERENCE.md](./docs/UI_REFERENCE.md) | FuyaoManager console implementation reference |
| [contracts/theme/README.md](./contracts/theme/README.md) | Theme contract specification |
| [deploy/fuyao-admin/README.md](./deploy/fuyao-admin/README.md) | Production server layout, low-memory builds, and companion services |
| [backend/README.md](./backend/README.md) | Backend development and Go test setup |
| [frontend/README.md](./frontend/README.md) | Console structure and development commands |
| [packages/manager-ui/README.md](./packages/manager-ui/README.md) | Shared UI components and versioned GitHub Release packages |
| [tests/README.md](./tests/README.md) | Frontend test layout and fixtures |

## License

FuyaoManager is licensed under [AGPL-3.0-only](./LICENSE). External theme projects keep their own licenses.

## AI-Assisted Development

This project was developed with assistance from generative AI.

[![Vibe PR](https://raw.githubusercontent.com/fenxer/llm-things/main/stickers/vibe-pr.svg)](https://github.com/fenxer/llm-things/blob/main/stickers/vibe-pr.svg)
