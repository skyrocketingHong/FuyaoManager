English | [简体中文](./CI_UPDATES_ZH.md)

# CI builds and application updates

The root `package.json` holds the complete version, Build Train and unmarked serial. The following commands run offline with Node.js and npm.

- `npm run version:show` prints the display version and Build Number.
- `npm run build:bump` starts one development batch. The first call saves the last release serial as `betaFrom`. Further calls increment the serial. Checks, retries and builds reuse that number.
- `npm run version:set -- Y.M.P` promotes the final Beta source. Starting at `1A123`, three batches give `1A9125`. A patch release then uses `1A125`, a minor release `1B3`. Only distribution metadata changes.
- `npm run version:check` verifies that the root manifest, console manifest and Go defaults match. If they differ, inspect the root manifest before regenerating with `npm run version:sync`.

Both `/api/v1/version` and `release.json` expose the complete version and build number. Display labels omit trailing zero fields for unsuffixed versions, so `27.0.0` appears as `27`. The console and running backend can show different builds after a frontend-only update.

GitHub Actions validates the backend against PostgreSQL, builds the frontend once and cross-compiles the Linux amd64 application and supervisor. The main and dev channels retain `build-<run-id>-<attempt>` for immutable CI archive lookup and provenance checks. The prerelease notes carry the product Build Number in the `Build` field. Older archives remain available for rollback. Pull requests never publish bundles. Real-theme integration remains a separate manual input.

The architecture and maintenance flow are adapted from robot-platform's
`deploy/server/manager`, `backend/internal/httpapi/platform_update.go`,
`libraries/platform-ui/lib/platformMaintenance.ts` and
`modules/frontend-updates/ui/src/PlatformComponentsPage.tsx`.
GitHub replaces GitLab; immutable systemd release directories replace Docker
slots. FuyaoManager keeps one production application and main/dev update channels.
Its PostgreSQL database, themes, site data, published websites and Caddy remain
in their existing persistent locations.

## Shared UI package

The package has its own stable Build Number in `manager-ui/package.json`. The minor field selects the train letter (0 = A, 25 = Z, 26 = AA). A patch advances the serial. A new minor starts at 1. A new year also advances the numeric generation. The first numbered release is `27.2.6 (1C1)`. Older archives keep their original contents.

Use `npm run ui:sync -- --bump` for a patch or `npm run ui:sync -- --set Y.M.P` for an approved target. Run `npm run version:check` and `npm run ui:check` to validate the manifests, build number, frontend dependency and archive. Retries only repeat checks. Publication verifies the prior release tag, digest and serial.

On a fresh checkout, run `npm run frontend:install` at the repository root. It installs the shared package dependencies and runs `npm run ui:check` to build `packages/manager-ui/dist/manager-ui-Y.M.P.tgz` from source and verify the console dependency and public aurora scripts. It then installs the console dependencies. After changing package contents, run `npm run ui:sync -- --bump` and reinstall the console. Keep generated archives out of Git.

A dedicated job builds and tests the shared package. The console verifies its SHA-256 and installs that archive. Linux packaging waits for the backend, console and any requested theme integration tests. Only the publication job has write access to repository contents.

- A push or manual build on `main` publishes new package versions as separate [GitHub Releases](https://github.com/skyrocketingHong/FuyaoManager/releases) tagged `manager-ui-vY.M.P`. Each carries the exact tarball tested by the console and `SHA256SUMS`. Package releases stay out of the app's Latest slot and update channels. The npm registry is unused.
- A matching version and digest reuse the existing release. A digest mismatch, occupied tag or incomplete release stops publication. Check the source and build environment, and assign a new version to changed content. Preserve previous tags. Re-run all jobs on a publication retry to keep the application manifest and run attempt aligned.
- `dev` publishes application prereleases only. Pull requests only validate. To prepare robot platform for offline builds, run `npm run ui:sync -- --platform <checkout>` at this repository's root after publication. It downloads the release asset for the package manifest version, verifies GitHub's SHA-256, writes to the target `vendor/` and updates its dependency. Run this separately from a version bump.

## Components

| Component                           | Responsibility                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`          | Shared package and application checks, builds and releases                                            |
| `scripts/publish-releases.mjs`       | Provenance and digest checks, package and application publication                                     |
| `scripts/package-release.py`        | Cross-compilation, build identity, per-file SHA-256 manifest and archive                              |
| `backend/cmd/fuyao-manager-updater` | Independent root-owned systemd supervisor                                                             |
| `backend/internal/platformupdate`   | GitHub provenance, extraction, admission, task journal, activation and recovery                       |
| `/api/v1/admin/updates`             | Administrator and CSRF protected proxy over a fixed Unix socket                                       |
| `/updates`                          | Version checks, selected deployment, channel, automatic updates, pinning, rollback and task/log views |

## Updating from the console

Components lists the application, console, Caddy and decoration package. Running versions, candidates and confirmations show the full build number for application and console builds, such as `27 (1A99)`. A short commit identifies older builds without a build number. Open a version to see the full commit and CI run. Caddy and decorations use their own upstream versions.

Use the application row’s menu to choose a build. Rollbacks appear in the corresponding row menu when available. A console-only update rechecks the candidate on confirmation. The supervisor checks its run ID and commit under the admission lock. A full application update switches both application and console.

Tasks and logs shows the latest task phase or terminal receipt and links to related audit events. Audit success records the HTTP result. Verify the actual switch in the task receipt. Update settings covers the channel, automatic updates, pinning and the read-only GitHub token.

## Update behavior

The supervisor selects successful runs of this repository's `ci.yml`, excluding
forks and pull requests. Before installation it rechecks the exact run attempt,
downloads the matching release asset, verifies GitHub's SHA-256 digest and the
manifest's repository, commit, run, attempt, branch and architecture. Extraction
rejects links, duplicate entries, path traversal and oversized archives. Every
listed file must match its SHA-256; executables must be Linux x86-64 ELF files.

The package is staged before stopping the application. The fixed root-installed
preparation command backs up PostgreSQL and configuration, then invokes the
candidate CLI as `fuyao-admin`. The supervisor records its switch journal,
stops `fuyao-admin.service`, atomically switches `current`, starts it and checks
`/api/v1/version` for the exact commit. Failure restores and verifies the previous
program. An interrupted switch is recovered on supervisor restart without
resubmitting the deployment. The supervisor binary is replaced from the same
verified package after application verification.

The UI distinguishes accepted tasks, successful verification, failed preparation,
verified rollback and recovery requiring operator attention. An interrupted HTTP
request is resolved by reading the original task, not automatically submitting
another write. Source and channel changes invalidate checked candidates;
pinning blocks manual and automatic deployment. Automatic updates are off on
initial installation; enabling them checks every five minutes.

Database schema changes require a separate operator migration. For the blog
database cutover, stop writes and back up the database and legacy content before
running the candidate migration; verify every scope before switching service.
Automated updates and rollback only accept packages with the current schema;
an incompatible previous program is not offered as a rollback candidate.
Application rollback does not restore a database backup or website content.
Published websites retain their separate frozen artifacts during this migration.

## Installation and configuration

Initial installation is an operator action. Install Python 3 and PostgreSQL
client tools compatible with the server. Use a successful CI prerelease, verify
its asset digest, and preserve the old application and a database backup before
switching. The supervisor's `stage` operator command uses the same package
verifier as routine updates:

```text
fuyao-manager-updater stage ARCHIVE NEW_RELEASE_DIR OWNER/REPO COMMIT RUN_ID ATTEMPT BRANCH --verified-download
```

Install `fuyao-manager-updater.service` and the supervisor binary under
`/srv/fuyao-admin/updater/`. Install `prepare-update.sh` as
`/usr/local/libexec/fuyao-manager-prepare`. All those files, their parent
directories, `/srv/fuyao-admin/etc/{db.env,config.env,updater.json}` and release
directories must be owned by root and must not be writable by the application
account. Use `updater.example.json` as the initial root-owned configuration.
Set `FUYAO_ADMIN_UPDATER_SOCKET=/run/fuyao-manager-updater/control.sock` in the
application's existing environment file. After `systemctl daemon-reload`, enable
`fuyao-manager-updater.service` and restart `fuyao-admin.service`.

Only the `fuyao-admin` Unix group can reach the supervisor socket. The supervisor
has no TCP listener, general command endpoint or browser-controlled repository.
The configured GitHub repository and deployment command can only be changed by
an operator. Public release assets work anonymously. An optional read token can
be set or cleared on the maintenance page to increase GitHub API quota; it is
stored separately with mode 0600 and is never returned to the browser or audit
log. Root-only task state and token files live under `/srv/fuyao-admin/update/`.

Check both services and `/api/v1/version` after installation. Verify that the
application cannot write the installation or read the token. Normal updates then
use **Operations → Platform updates**. Keep backups and the previous
release until operational verification is complete. Release cleanup is an
operator action and must preserve external theme dependency references.

The console manifest and the default Go version are synchronized
from the root package version with `npm run version:set -- Y.M.P`. Apply the
repository's authorization rules before changing the annual or major segment.

## Separate console updates

The updater manages the console behind its own pointer: `/srv/fuyao-admin/ui/current` names a release’s `frontend/dist` and `ui/previous` keeps the one before it. Once the service’s `FUYAO_ADMIN_UI_DIR` names `ui/current`, `update-frontend` and `rollback-frontend` only rewrite that pointer atomically: no command runs and the service is not restarted, while `update` and `rollback` still switch the service together with the console. A `null` `frontend` in the status means the installation has no pointer yet (the console follows the service release); finish one full update and point `FUYAO_ADMIN_UI_DIR` at `ui/current` first. A console update needs a version not older than the active console and a different commit; a console rollback needs the previous console release to remain under `releases/`.

### Caddy executable updates

The **Caddy** row under Components checks the installed daemon against the latest stable Linux build from `caddyserver/caddy`. An administrator confirms the exact version change and service restart. The platform pin also blocks Caddy updates. The automatic application update setting applies only to FuyaoManager.

Enrollment is an operator action. The updater expects `/usr/bin/caddy` to resolve to the regular executable `<updater root>/caddy/caddy`. That executable and its ancestors must be root-owned and unwritable by group or others. Use the host package manager’s diversion or alternatives mechanism when it owns `/usr/bin/caddy`. First preserve the installed binary, copy it with its permissions to the managed path, and point the original executable path there. Restart `caddy.service` in a maintenance window and confirm that its MainPID is running the managed executable. The service needs permission to bind its configured ports via the systemd unit. Keep the complete configuration at `/etc/caddy/Caddyfile` and the private admin socket at `/run/caddy/admin.sock`.

Choose **Check Caddy version**, then **Update Caddy**. The updater verifies the archive SHA-256 against the checked GitHub release, compares nonstandard modules, and validates and adapts the full configuration as the service user under the shared Caddy deployment lock. It keeps the previous binary at `<updater root>/caddy/caddy.previous`, replaces the executable atomically, restarts Caddy and checks the running executable and active configuration. Custom installations whose modules or adapted configuration would change require operator maintenance. For a failed restart, refresh **Tasks and logs** to read the original result. If recovery requires intervention, restore Caddy as the operator and choose **Check Caddy version** to verify the repaired target or previous version.

### Decoration package updates

**Platform updates → Decoration package** sits alongside **Caddy**. Follow [one-time setup](../deploy/fuyao-admin/README.md#enable-the-supervisor-once) to upgrade the application and supervisor, enable `"decorations": true` in root-owned `updater.json` and grant the service read-only access to `<root>/decorations`. The supervisor uses the existing Unix socket. The platform pin blocks installation and rollback. Automatic application updates leave decoration packages alone.

1. **Check decoration updates** verifies the active package and the resources served by the application, then checks the public [skyrocketingHong/FuyaoDecorations releases](https://github.com/skyrocketingHong/FuyaoDecorations/releases) anonymously. The source is fixed. Only the latest stable `vY.M.P` release with a single matching `fuyao-decorations-browser-Y.M.P.tgz` asset and a SHA-256 digest from the GitHub API qualifies. Drafts, prereleases and npm archives are ineligible.
2. **Install decoration package** shows the checked target. The console offers newer versions and also allows an initial independent installation matching the bundled version. At confirmation the supervisor rechecks the current pointer and the selected release digest. It verifies the download, stages the archive, checks the version and `fuyao.decorations.browser/v1` contract in `release.json`, and verifies each file against its SHA-256. A conflicting version directory or a failed check stops activation.
3. The supervisor atomically switches `current.json` and reads `/decorations/current.json` through the local application. It compares the served `index.js`, `runtime/index.js` and `style.css` under `/decorations/versions/Y.M.P/` with the installed files. Wait for **Completed and verified** in **Tasks and logs**, then reload open pages. A browser that cannot load the selected package falls back to the bundled assets.
4. **Roll back decoration package** targets only the recorded previous package. The supervisor rechecks its files and recorded manifest digest. If the previous package was bundled, it removes the pointer and verifies that the application returns HTTP 404 for it. The service keeps running. Keep old directories for existing tabs and rollback.

If verification after switching fails, the supervisor tries to restore and verify the previous selection. If the request is interrupted, read the original task before taking further action. For `recovery_required`, verify directory ownership, the application path and the resources served. Restore the target or previous selection if needed, then choose **Check decoration updates** to reconcile the task. Avoid resubmitting the installation during recovery.

## Remove old images and Manager releases

Open **Server** as a platform administrator and refresh **Docker images** or **Manager releases**. Check names, IDs, sizes and protection reasons before selecting up to 50 items. The confirmation lists the full selection and initially focuses Cancel. Check each result and the available disk space afterwards. Logical image sizes include shared layers. The releases tab reports local backup file lengths separately. Backups are read-only and never selectable. After a failure or interruption, refresh the inventory and match the original IDs to the last receipt before making another selection. The console never automatically resubmits a removal.

The [updater example](../deploy/fuyao-admin/updater.example.json) disables both capabilities. Back up configuration, packages and rollback pointers, install the matching updater, set `storage` in the root-owned configuration and restart the independent updater. Check registered theme sources and historical build dependencies, then read the inventory again. Replace the sample repository with one approved for the installation.

```json
{
  "storage": {
    "releases": true,
    "dockerRepositories": ["registry.example.test/team/service"],
    "keepImages": ["registry.example.test/team/service:rollback"]
  }
}
```

- Match `dockerRepositories` exactly as reported by Docker, without tags or wildcards. An empty list disables image cleanup. Use full tags, image IDs or repository digests in `keepImages`. The management service calls a fixed updater capability. Only the updater accesses Docker Engine through the local Unix socket. Never grant the application access to the Docker socket or general sudo.
- Protect references held by running and stopped containers, repositories outside policy, images without a unique tag, additional digests, operator reservations and Radar's staged, admitted and rollback images. Install the matching Radar controller and reserve any existing rollback image in `keepImages` before enabling that repository. Later successful deployments record the previous image. Delete by full image ID with force and recursive parent deletion disabled. Caches, containers and volumes stay intact.
- `releases` covers verified CI packages in the updater's release tree. Preserve the current and previous service and console releases, theme sources and historical build dependencies. Unmanaged directories, missing manifests, unexpected links and digest failures block removal. The operation lock excludes updates, rollbacks and pending recovery. Website releases, backups and logs stay separate.
- Admission rechecks the administrator session, CSRF token, strong inventory ETag, the entire selection and current references. The updater retains the latest receipts in `update/cleanup-images.json` and `update/cleanup-releases.json`. An interruption can leave a partial batch. Unverified entries remain marked. Restore the previous settings and restart the updater to revoke cleanup. Deletions cannot be undone. Reacquire an exact image or package from a trusted source if needed.
