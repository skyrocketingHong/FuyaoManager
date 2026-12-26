English | [简体中文](./ADMINISTRATION_ZH.md)

# Users, permissions, audit logs and integrations

Under Platform administration, Users & access, Integrations and Operation logs require a full administrator session. The server checks the platform role and validates Origin and CSRF for writes. All users can open Account settings and Preferences from the account menu at the bottom of the sidebar.

## Accounts and authorization

Creating a user creates a member account and returns a single-use code valid for ten minutes. The code appears only in the current dialog and is cleared on close. Reissuing expires unused older codes. New accounts redeem into a restricted session, bind a passkey for the current domain, and then enter the console. Accounts already bound can use a newly issued code for recovery.

The Manage drawer edits username/display name, changes platform roles, enables/disables/deletes accounts, assigns individual site memberships, lists/revokes active sessions and revokes passkeys.

| Scope    | Role                  | Access                                                                          |
| -------- | --------------------- | ------------------------------------------------------------------------------- |
| Platform | Administrator         | Manage accounts, site authorization and audit records                           |
| Platform | Member                | Use site business functions explicitly granted to the account                   |
| Site     | Owner, editor, viewer | Existing per-site API rules; a platform-role change does not rewrite site roles |

Transactions protect the last active administrator and each site's last active owner. An account cannot disable or delete itself; deleted accounts cannot be restored. Disabling revokes sessions, unused codes and pending ceremonies. Re-enabling never revives old artifacts. Deletion retains history, site content and business releases. Passkey revocation also revokes the account's login artifacts, and cannot remove your last passkey for the current domain. Session metadata includes full/restricted scope, last seen, expiry and the current-session marker; validity is not presented as live connectivity.

Lifecycle and membership writes share the same transaction lock. Passkey sign-in locks and rechecks the verified credential when inserting its session, preventing late verification from recreating access after revocation. These boundaries cover ASVS 8.2.1, 8.2.2, 8.3.1, 7.4.1 and 7.4.2.

## Operation logs

Detail includes the target username, before/after platform role, account status or site role, and the exact revoked session/passkey ID. Canonical values come from the write transaction; absent historical detail is not fabricated (migration 0015).

Records start accumulating after migration 0014 is deployed; historical events are not fabricated. Filter and page by operator, operation, outcome, time range or keyword. Expanded rows show event/account/site IDs, the API template and transport peer. Forwarded headers are not trusted, so the peer may be the reverse proxy.

The log covers authentication, administrative/business mutations and denied requests. Superseded reads canceled by filter changes are not recorded as failed operations. Administrative changes and their success event commit together; other requests are recorded by HTTP outcome, with persistence failures written to the service log. Allowlisted fields exclude codes, cookies, CSRF tokens, request bodies, raw query strings and credential bytes (ASVS 16.2.1, 16.2.5, 16.3.1, 16.3.2). Account details likewise expose only key/session metadata.

The management HTTP surface provides audit reads only. PostgreSQL records follow the existing database backup process; no external centralized audit archive is configured in this iteration. Detailed build output remains on the builds page.

## Preferences and integrations

Preferences (`/appearance`) stores appearance, date and time, and decoration choices in this browser. Decorations includes manual display, schedules and the calendar. Administrators can open Platform updates to manage the decoration package.

Integrations (`/integrations`) provides separate tabs for the map and AI services. Each tab loads, tests and saves its own configuration. The console asks before leaving a modified form.

The personal appearance provides light, dark and system modes, twelve accent presets, a custom color picker and reset. Changes immediately update console components and CSS variables and persist in the browser. System mode follows OS changes; other tabs synchronize. The quick toggle in the account menu preserves the accent. Error/warning colors remain semantic; custom accent text is adjusted for contrast against its actual surfaces.

The map service stores the platform library's AMap browser key, service host, and security code. The `GET|PUT /api/v1/content/amap` endpoint guards saves with an ETag and keeps the security code write-only. Site builds that use platform sources can use the configured service host. The console's Places picker and album map run the AMap SDK in a sandboxed frame and use the console's own `/_AMapService/` proxy. The console obtains a one-hour map ticket from the same-origin proxy and passes it to the frame. The proxy verifies the ticket and adds the security code to the upstream request. Update the backend and console together for this feature. Redact the ticket path segment from proxy access logs. The SDK connects directly to AMap for initialization and basemap assets. Manual coordinate entry remains available if the picker fails to load.

The AI service settings include the API format (OpenAI-compatible Chat Completions or Anthropic Messages), the base URL, the model name and a write-only API key, with nothing preset. The photo dialog's "Generate with AI" produces a title, description and alt text from the picture; the article editor's "Draft summary and tags" produces a summary and tag suggestions. Both call the model through the backend and fill the form as a draft; saving stays with the administrator. The endpoints are `GET|PUT /api/v1/content/ai`, `POST /api/v1/ai/describe-photo` and `POST /api/v1/ai/draft-post`.

See the [management OpenAPI](../contracts/openapi/openapi.yaml) for the contract and [UI_REFERENCE.md](./UI_REFERENCE.md) for reused UI sources. Business publishing stays isolated: account authorization and appearance changes do not apply Caddy or switch running websites.

## Manage static outputs

A platform administrator who owns the site can select individual or multiple entries in the site’s deployment records. **Delete output** keeps the history. Removing a build's output closes its preview and publishing options. Removing a historical release's output makes it unavailable for rollback.

**Delete records and files** permanently removes the selected records and the files they own. For builds this includes preview output and the entire task workspace. Failed records and records whose output has already been removed are eligible. Close any active preview and remove historical releases that reference a build before deleting the build. Running tasks and live releases are protected.

The platform checks the whole selection before deletion. The live release, any historical release still referenced by the edge and active previews are protected. After closing the preview or synchronizing the edge, select the outputs again. An interrupted removal is marked Cleanup pending and can be retried from the original record.

## Install themes from GitHub

Set `FUYAO_ADMIN_THEME_SOURCES` in the service environment. Each entry specifies a public GitHub HTTPS repository, theme ID, branch and theme directory. FuyaoHomepage uses the following configuration.

```sh
FUYAO_ADMIN_THEME_SOURCES='[{"id":"fuyao-homepage","url":"https://github.com/skyrocketingHong/FuyaoHomepage","branch":"main","path":"site"}]'
```

After restarting the service, a platform administrator can check and install updates under Themes → GitHub sources. The platform validates the theme manifest, configuration contract and npm lockfile, downloads the checked commit, installs dependencies in a private directory and registers the version. Select the version in a site's theme settings, then use the existing build, preview and publish workflow. A version already in the catalog keeps its original source. Installation progress is held by the running service. After a restart, check the catalog and retry the installation if needed.

Installed packages live in `themes/github` beside the configured site data directory. They remain accessible when a new application release is activated. Platform administrators can remove an unused version in the theme catalog. This removes its registration and managed GitHub package. Operator-provided local source directories remain on disk. Site selections, build records, registrations sharing the package, and active legacy media tasks protect the version. The manager processes new platform and site album tasks independently of their themes. Completed media tasks retain their history. Administrators can retry interrupted package cleanup from the catalog.

The service needs Git, Node.js 22 or later, npm, and access to GitHub and the public npm registry. Theme build scripts run with the service account's privileges. Configure repositories whose release process you trust.

## Server resources

Platform administrators can open **Server** to see the system, CPU, load, memory, swap, filesystems and network visible to Manager, alongside process and cgroup v2 measurements. On Linux, CPU and network rates use two samples about 200ms apart. Load averages cover 1, 5 and 15 minutes. Refresh defaults to every five seconds and pauses in hidden tabs. You can pause it or refresh manually. Failed refreshes mark stale data. Missing measurements show as unavailable.

System, Manager, builds, site releases and the accessible default Docker directory share a row when they are on the same filesystem. Available space uses blocks allocatable by the service account. Usage divides used space by the sum of used and available space. Reserved blocks can make the sum smaller than total capacity. Less than 10% available blocks or free inodes triggers a warning without deleting data. Check custom Docker mounts separately. The page excludes addresses, environment variables, command lines and local paths.
