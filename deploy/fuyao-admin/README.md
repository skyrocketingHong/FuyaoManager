# fuyao-admin server deployment

English | [简体中文](./README_ZH.md)

Use the [verified CI application bundle](../../docs/CI_UPDATES.md) for routine deployments and updates. The bundle includes the compiled console with `manager-ui`. The separate `manager-ui-vY.M.P` release is for projects that build their own frontends.

## Layout on the server

```text
/srv/fuyao-admin/
├── current -> releases/<commit-sha>     # the deployed version
├── releases/<commit-sha>/               # program: binary + console + contracts
│   ├── fuyao-admin                      # linux/amd64 binary
│   ├── frontend/                        # built React console (vite dist)
│   └── contracts/                       # management HTTP and theme contracts
├── ui/                                 # console pointer: current -> a release's frontend/dist, previous keeps the one before
├── decorations/                        # optional, root-owned browser packages
│   ├── current.json                     # absent when the bundled package is selected
│   └── versions/<Y.M.P>/                # verified browser release
├── themes/<theme-id>/<version>/         # independent theme package, site/ and deps
├── static-page/                         # public page; no management bundle
├── backups/                             # access-restricted program/DB/config backups
├── data/                                # persistent runtime data (never inside releases/)
│   ├── sites/                           # per-site content/config trees
│   ├── builds/                          # build task workspaces, snapshots, artifacts
│   ├── public-page/                     # published public-page settings
│   └── releases/                        # frozen release dirs + per-site `current` pointer
└── etc/
    ├── db.env                           # FUYAO_ADMIN_DATABASE_URL (mode 600)
    ├── config.env                       # remaining environment (mode 600)
    └── updater.json                     # root-owned supervisor configuration
```

Program and data are separated: replacing `current` never touches content, releases, or the database.

## Topology (deployed: HTTPS domain)

- The production console lives at `https://manager.fuyaoskyrocket.ing`. The management API listens on loopback only (`127.0.0.1:8787`); Caddy terminates TLS and reverse-proxies.
- The **public** vhost serves the built-in public page and its published `/page-settings.json`. It permits only the page and its named resources. The HTTPS route appears as a website on the platform home after Caddy inventory sync.
- The **private** vhost (same hostname, bound to the private-network address) reverse-proxies to the loopback listener; both vhosts share the hostname's automatically issued certificate. Its configuration, the split-DNS setup, and the full cutover runbook are operator-local documents by policy (not committed to the repository); see the deployment runbook kept with the server's ops notes.
- Private build previews keep their own bind/port/URL rules (platform-allocated ports on the private address, default `20000-20100`); the management domain is not a blanket replacement for them.
- Published sites are served by the system Caddy through the platform-managed snippet at `/etc/caddy/fuyao-admin/fuyao-admin.caddy` (imported from `/etc/caddy/Caddyfile`). Private entries bind exactly the private address; public entries bind all interfaces and are announced with the public IP.
- Registered sources use the fixed zero-argument Caddy control and read-only inventory helpers. Follow the [Caddy source control setup](../../docs/CADDY_INTEGRATION.md#source-controller-installation) for the service account's grants.
- Passkeys require the domain relying party (`FUYAO_ADMIN_RP_ID=manager.fuyaoskyrocket.ing`, HTTPS origins); the one-time CLI code is the identity-proofing and recovery entry.

## Files in this directory

- `fuyao-admin.service` — systemd unit (low-privilege user, cgroup memory limit, NODE_OPTIONS heap tuning for the 2 GB host).
- `config.example.env` — public production environment template (HTTPS domain topology); private bind addresses and preview URLs come from operator-local configuration and retain their existing values on upgrade.
- `fuyao-caddy-apply` — the operator-controlled validate+reload helper installed at `/usr/local/sbin`.
- `static-page/` — the standalone public landing page (deployed to its own directory, e.g. `/srv/fuyao-admin/static-page`; not part of the console bundle).
- `caddy/manager.public.caddy.example` — the public static vhost template.

## Site builds on small servers

The runner executes one theme build at a time. The default 45-minute limit covers preparation, compilation, and artifact collection once the runner claims the task. Set `FUYAO_ADMIN_BUILD_TIMEOUT` in `config.env` to a positive duration such as `1h` when builds need more time. Task details distinguish a deadline, a service shutdown, and an unexpected process exit. Start a new build after a service restart interrupts a running one.

## Manual deployment from a source checkout

1. Back up the database, current program and configuration. Record the current pointer. On the build machine, run the following commands from the repository root. The first command builds and checks `manager-ui` before installing console dependencies.
   ```bash
   npm run frontend:install
   manager_stage="$(mktemp -d "${TMPDIR:-/tmp}/fuyao-manager-release.XXXXXX")"
   mkdir -p "$manager_stage/frontend/dist" "$manager_stage/contracts" "$manager_stage/backend/album-indexer"
   CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go -C backend build -o "$manager_stage/fuyao-admin" ./cmd/fuyao-admin
   npm --prefix frontend run build
   cp -R frontend/dist/. "$manager_stage/frontend/dist/"
   cp package.json "$manager_stage/"
   cp backend/go.mod "$manager_stage/backend/"
   cp backend/album-indexer/{index.mjs,package.json,package-lock.json} "$manager_stage/backend/album-indexer/"
   npm --prefix "$manager_stage/backend/album-indexer" ci --omit=dev --ignore-scripts --no-bin-links --os=linux --cpu=x64 --libc=glibc
   cp -R contracts/. "$manager_stage/contracts/"
   cp -R deploy/fuyao-admin/static-page "$manager_stage/static-page"
   chmod 0755 "$manager_stage/fuyao-admin"
   ```
   Stop packaging on any failure and keep the live pointer unchanged. Remove the temporary directory when verification is finished.
2. Keep every registered theme version under `/srv/fuyao-admin/themes/<theme-id>/<version>/`, including its source, package.json, lockfile and installed dependencies. Retain versions referenced by sites. Install dependencies as the service user, or restore ownership after a root install.
3. Upload into a new `/srv/fuyao-admin/releases/<sha>/`, verify the binary digest and executable mode, and install the public page into its separate `static-page/` directory. When retaining an old environment file, repoint `FUYAO_ADMIN_THEME_CONTRACTS` to the new release's `contracts/theme`, not the pre-split `theme/contracts/theme`.
4. Stop the management service. From a new-release working directory accessible to the service user, load the operator environment and run the new binary's `migrate`; then run `register-theme` with explicit `--contracts` and each theme package's `site/` path. Only after success, atomically replace `current` and start the service. Do not start a binary requiring unapplied migrations or invoke the service user's CLI from an inaccessible root working directory.
5. Merge the independent entrance configuration, adapt and validate the complete Caddyfile as the actual Caddy reload user, check that published-site listeners are included, then reload. Grant that user only the required read/traverse and default inherited ACLs on the managed directory: an unreadable import glob may otherwise be silently omitted, so a successful root-only check is insufficient. The public IPv4 is NAT-mapped and cannot be used as a local bind address; the private proxy entrance must bind explicitly. Private DNS and full operator commands stay in the local runbook.
6. Verify service readiness, trusted TLS, private authentication state and public isolation before deleting old programs. Relocate registered theme sources and historical workspace dependency links first; stop cleanup if lockfiles or installed-dependency records differ. Preserve site content, snapshots and business releases under `data/`.

Production was switched to application commit `dc0a4ad` on 2026-11-12,
with migration 0012 applied and old program directories removed. See M5
in the roadmap for actual verification and remaining manual acceptance.

Complete the queued album tasks before rolling back to a version that still uses a theme for processing. Leave the existing album theme setting in the service environment while that release remains a rollback option.

Rollback: restore the old program from its restricted backup archive if its directory was removed, then restore the corresponding program pointer, environment and entrance configuration together. A pointer change does not downgrade the database. Check migration and authentication semantics before rolling back; restore the last good configuration rather than repeatedly restarting a failing version.

## Public page site

Install the updated `static-page/` files and the public Caddy template alongside the new application release. Use a dedicated root-owned public source file outside the legacy generated snippets. In the master Caddyfile, import that file by its exact absolute path. When upgrading a wildcard import, ensure the old public file is loaded only once and keep the imports for other virtual hosts intact. Validate and reload as the Caddy service account.

Create a dedicated publication directory owned by `fuyao-admin`. Give the `caddy` user traversal on the data directory and read/traversal permissions on the dedicated directory.

```bash
sudo install -d -o fuyao-admin -g fuyao-admin -m 0750 /srv/fuyao-admin/data/public-page
sudo setfacl -m u:caddy:--x /srv/fuyao-admin/data
sudo setfacl -m u:caddy:r-x /srv/fuyao-admin/data/public-page
```

Set `FUYAO_ADMIN_PUBLIC_PAGE_DIR=/srv/fuyao-admin/data/public-page` in `/srv/fuyao-admin/etc/config.env` and restart the management service. Sync Caddy from the platform home to find the public website. Open its **Public page** entry to publish the title, notice, template, color scheme and background. The service atomically replaces `page-settings.json` with mode `0644`. Caddy uses the bundled defaults and any existing `appearance.css` until the first publish. Preserve the publication directory across upgrades.

To manage the Caddy source from the same website, use the [public source registration procedure](../../docs/CADDY_INTEGRATION.md#public-page-source-registration). After publishing, confirm from an external network that `/page-settings.json` returns the saved content and that `/api/`, `/assets/` and preview paths return 404. From the private network, verify that the same hostname still opens the console.

## Apple Watch Challenge Radar

The [Radar repository](https://github.com/skyrocketingHong/AppleWatchChallengeRadar) owns the Rust program, Dockerfile, Compose manifest and collector configuration. The console's **Apple Watch Challenge Radar** page shows the container and deployment status, recent runtime and operation logs, and the six published calendar files.

1. Install Docker Engine, the Compose plugin and Python 3 on the Manager host. As root, copy Radar's image-only `compose.yaml` to `/srv/apple-watch-challenge-radar/compose.yaml` and its production configuration to the sibling `config/` directory. Keep the deployment directory and manifest root-owned. The non-root container UID 10001 needs read access to its mounted configuration and write access to `/var/lib/apple-watch-challenge-radar` and `/var/www/apple-watch-challenges`. Preserve the Caddy account's access to the calendars. Keep notification credentials in the mounted configuration with access restricted to root and the container identity.
2. Install `fuyao-radar-control` as root-owned `/usr/local/sbin/fuyao-radar-control` (0755), and install `fuyao-radar-operation@.service` under `/etc/systemd/system/` (0644). Validate `fuyao-radar.sudoers` with `visudo -cf`, then install it as root-owned `/etc/sudoers.d/fuyao-radar` (0440). Run `systemctl daemon-reload`. The sudo entry grants only the zero-argument control program.
3. Build the verified Radar commit for the server architecture. Load the image locally on the Docker host as `apple-watch-challenge-radar:<full-commit>` with the matching OCI label `org.opencontainers.image.revision`. Write that tag to `/srv/apple-watch-challenge-radar/staged-image` by atomic rename. The browser selects a fixed action. The control program uses this staged image and has Docker pull and build disabled.
4. For a Python installation, disable and stop the legacy timer, wait for its service to exit, and back up the SQLite directory and published calendars before changing ownership or starting the container. Keep both schedulers from running concurrently. Enable `FUYAO_ADMIN_RADAR_ENABLED=true` and restart Manager. An administrator can select **Deploy** once the staged image appears, or host operations can submit the same action through the fixed control program.
5. Check the operation result, container health, recent logs and the existing public calendar URL. Calendar preview is read-only, limited to 2 MiB per file. Runtime logs come from the current container. Deployment logs use a dedicated root-owned log with up to 256 KiB of retained output across the four service operations. Each fetch returns up to 500 lines and retains at most 64 KiB.

A failed image switch attempts to restore the previous local container image and run state. Keep the previous image until acceptance. For a full return to the Python scheduler, stop the managed container before restoring the backed-up data and re-enabling the old timer. Keep the program and UI pointer rollback for Manager independent of the calendar data.

## Operations

```bash
systemctl status fuyao-admin          # state
journalctl -u fuyao-admin -f          # logs
systemctl restart fuyao-admin         # restart (build executor recovers interrupted tasks)
fuyao-admin login-code --username fuyao   # identity-confirmation / recovery code (on the server)
fuyao-admin revoke-sessions --username fuyao
```

## Independent decoration releases

In **Platform updates** (`/updates`), **Decoration package** appears alongside **Caddy**. A platform administrator can check, install and roll back console decorations. The browser runs these files as trusted same-origin code. Keep them separate from site uploads and other user-writable data.

### Enable the supervisor once

1. Back up the application, supervisor, configuration and any existing decoration pointer and versions. Upgrade the backend, console and independent `fuyao-manager-updater` together. In the [supervisor configuration](./updater.example.json), `root` names the installation directory. The examples below use `/srv/fuyao-admin`.
2. As root, create `<root>/decorations` and `<root>/decorations/versions` with mode `0755`. The installation root, both directories and any existing package files must be root-owned and unwritable by group or others. Check existing ownership and contents before adopting a directory. Do not use symbolic links or hard-linked files.

   ```sh
   install -d -o root -g root -m 0755 /srv/fuyao-admin/decorations /srv/fuyao-admin/decorations/versions
   ```

3. Set the top-level field `"decorations": true` in the root-owned `<root>/etc/updater.json`. It defaults to `false`. In the [application environment](./config.example.env), point `FUYAO_ADMIN_DECORATIONS_DIR` at the same `<root>/decorations` directory. Give the service account read-only access. Keep the existing supervisor Unix socket.

   ```dotenv
   FUYAO_ADMIN_DECORATIONS_DIR=/srv/fuyao-admin/decorations
   FUYAO_ADMIN_UPDATER_SOCKET=/run/fuyao-manager-updater/control.sock
   ```

4. Restart `fuyao-manager-updater.service` and `fuyao-admin.service` to load these settings. Check that **Decoration package** reports the running version or **Bundled**. If it reports that management is unavailable, check the supervisor version, configuration, directory permissions and socket.

### Install or roll back

Choose **Check decoration updates**. The supervisor checks the latest stable `vY.M.P` release from [skyrocketingHong/FuyaoDecorations](https://github.com/skyrocketingHong/FuyaoDecorations/releases). Confirm the running and target versions before choosing **Install decoration package** or **Roll back decoration package**. Follow the original task in **Tasks and logs** through verification. Reload open pages after a successful switch. Subsequent switches require no console build or service restart.

Keep previous version directories for rollback and open tabs. The first rollback can return to the bundled package. See [package verification and recovery](../../docs/CI_UPDATES.md#decoration-package-updates) for the archive format, pointer checks and failure handling.
