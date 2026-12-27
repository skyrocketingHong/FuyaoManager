English | [简体中文](./CHANGELOG_ZH.md)

# Changelog

All notable changes to this project are documented here. The format is
based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); the
product uses the `Y.M.P` version scheme. API and theme-contract versions
are maintained separately.

## 27.3.0 (2026-12-28)

### Added

- Choose Liquid Glass in the console’s personal preferences. Adjust light and dark materials, refraction, lighting, backgrounds, motion and surface opacity. Compare day and night or review edits against saved settings before applying. Preferences stay in this browser, independent of site themes.
- The shared `manager-ui` 27.4.0 package adds the Liquid Glass skin and editor, retains number transitions and supports overlay scrollbars with section landmarks.

### Compatibility

- Business and Technology remain available. Refraction depends on browser and graphics support. Basic glass is the fallback, and reduced transparency uses solid surfaces.

## 27.2.3 (2026-12-28)

### Added

- Edit Fuyao Homepage glass settings under Deployments → Theme. Preview a draft locally, compare it with the original and build a full-site preview. Older themes retain their existing editors.
- Upload photos in batches, edit visibility and check upload receipts. Import places, record trips and repeat visits, and link photos and posts. Site owners can manage contribution channels.
- Browse the private challenge calendar by month, date and rule.

### Fixed

- Exclude private trip references and album information from frozen builds. Prevent stale reads from overwriting drafts when the content source changes.

## 27.2.2 (2026-12-27)

- Fix style leakage between nested skins and their popups. Keep input focus, selection and mounted content when changing skins or motion levels.
- Refine forms, sliders, calendars, tables, feedback and charts in the Technology skin. Appearance settings now show the modes, colors and effects available for the selected skin.
- Add `SkinScope` and `skinDefinition` in `manager-ui` 27.2.4. Existing control APIs remain compatible. Scoped decorative styles require browser support for CSS `@scope`.

## 27 (2026-12-24)

- Use the same annual version and build number in the frontend, backend and update packages. Keep CI identifiers for source verification, older updaters and rollback.

## 0.22.0 - 2026-12-20

- Align navigation, toolbar interactions, clipped table text, select menus and input focus with the [console design guide](./docs/ADMIN_UI_GUIDE.md). Expand the sidebar temporarily on narrow screens. A successful sign-in or passkey binding starts a wave from its trigger unless reduced motion is active.
- Administrators can inspect [system and process metrics](./docs/ADMINISTRATION.md#server-resources), filesystems and network interfaces and [remove unused images and releases](./docs/CI_UPDATES.md#remove-old-images-and-manager-releases). Removal is irreversible and disabled until the matching updater and operator permissions are in place.
- Edit [delegated Caddy app settings](./docs/CADDY_INTEGRATION.md#application-subconfigurations) as forms or JSON, validate, apply, verify and restore them. Existing website controls remain available. Update the controller and snapshot wrapper, register allowed fields, and verify autosave and startup recovery before enabling writes.
- Upgrade the management contract to OpenAPI 3.2.1 and display QUERY and additional methods in the API catalogue. Keep existing `/api/v1` paths, theme protocols and database schema.

## 0.21.4 - 2026-12-06

- Preview Apple Watch challenges from the service's ICS files, expand challenge details, and view or download the source calendar.
- Show each decoration once in the selected day's calendar, with its time slots and a live indicator for active effects today.
- Collapse the decoration schedule and filter rules by text, status, effect, or schedule type. The schedule headings scroll with the page.

## 0.21.2 - 2026-12-06

- Show builds, previews, automatic deployments, and release attempts in one site activity list. Publish or roll back from the matching artifact or release. Existing links still locate their records.
- Allow 45 minutes for site builds by default and make the timeout configurable. Build failures distinguish a deadline, a service shutdown, and a process exit or signal.

## 0.21.1 - 2026-12-06

- Carry matching article and site titles across navigation. Keep selection continuous across workspace tabs, sidebar groups, and split editor views.
- Move matching rows during filtering, sorting, reordering, and list changes, and expand menus, drawers, and dialogs from their triggering controls.
- Adjust compact lightbox timing and use short opacity transitions for supported changes under reduced motion.

## 0.21.0 - 2026-12-06

- Manage the independent AppleWatchChallengeRadar Docker service. Deploy an operator-staged image, start, stop or restart the service, and inspect recent runtime and deployment logs and published calendars.

## 0.20.4 - 2026-12-05

- The manager processes EXIF and WebP thumbnails for platform and site albums without selecting a theme. Sites can use the platform library as their album source.
- Successful builds discard the working content copy after sealing the snapshot and publication media.

## 0.20.3 - 2026-12-05

- The theme catalog shows which records prevent a version from being removed and links to site records the administrator can access. Deletion checks those references again.
- Without a configured platform album theme, new processing tasks use the highest compatible registered FuyaoHomepage version by semantic version order.

## 0.20.1 - 2026-12-03

- Check GitHub sources, install updates and remove registered versions in the Theme catalog. Open an exact version in an eligible site's Deployments workspace.
- Sites use one Deployments entry for theme settings, builds and previews, deployment tasks, and release history. Task links open the matching build or release, and failed builds show their recorded stage, message and exit code when available. Existing links keep working.
- Builds awaiting automatic deployment or still being published are protected from cleanup.

## 0.20.0 - 2026-12-03

- Cherry and peach blossoms drift across the screen from March through May. A lotus pond appears along the bottom edge from June through August. Maple leaves and osmanthus flowers fall from September through November.
- A breeze stirs the lotus leaves and flowers, a frog jumps, dragonflies fly over the pond, and ripples spread across the water.
- The decoration catalog now offers 40 effects and 46 presets. New schedules enable 43 rules. The three seasonal rules follow the existing calendar months, and the winter snowfall preset remains optional.

## 0.19.1 - 2026-12-03

- The 24 solar terms have new seasonal illustrations with separately animated details. Nine festival scenes now have their own movements, including a spreading boat wake, a swinging lantern and rising chimney smoke.
- Santa’s redrawn sleigh has a visible driver, two reindeer and reins, and follows a continuous arc. Silent fireworks alternate between a golden willow, a two-layer chrysanthemum and a tilted ring. Their bright cores cool to fading embers.
- Snowflakes cast soft shadows. Size affects their speed, contrast and drift, and occasional glints catch individual crystal branches.

## 0.19.0 - 2026-12-03

- Schedule a distinct illustration for each of the 24 Chinese solar terms. Each rule matches the local calendar day of its term. Santa’s sleigh joins the Christmas schedule alongside the winter village and snowfall. The console now has 37 effects and 43 presets, including 40 default rules.
- Festival illustrations fit more closely around their artwork. Small details such as the dragon boat’s wake and the harbour crane’s hook move independently. Fireworks use a locally implemented, silent Canvas animation with rising shells, particle bursts and fading trails. [Firework Simulator visual reference](https://github.com/NianBroken/Firework_Simulator)
- Snowflakes settle into the snow, shrink and fade. Each landing adds to the surrounding drifts, with a shared surface for the three layers of snow.

## 0.18.0 - 2026-12-02

- Display every matching decoration in table order, drawing each effect once. Fifteen presets cover Chinese statutory and traditional holidays, Christmas and National Memorial Day. Fireworks can appear with lanterns at Spring Festival, and the robot platform’s denser, mixed-size snowflakes can fall over a winter village at Christmas.
- Use the same calendar interval for holiday presets and custom schedules. Choose Gregorian or lunar dates, leap months, Qingming or Lunar New Year’s Eve. Set the duration, first and last times, and a daily, weekly, monthly or annual occurrence limit. Repeating rules store the relevant calendar fields and support month filters. The rule selector groups effect presets above general rules, including optional winter and evening schedules. Import all presets to append any missing rules. Existing schedules retain their order, times and enabled state.

## 0.17.3 - 2026-12-02

- Album maps and the place picker use the saved platform map key and can load AMap’s signed basemap tiles. Maps render beneath the loading indicator and can be retried in place.
- Model connection tests and article and photo drafts report a malformed upstream response in the selected console language.

## 0.17.2 - 2026-12-02

- On desktop, the content area keeps the same 12px gap below the top bar as below and beside the content. The top and bottom scroll-edge fades use the same depth, and pinned table headers move up with it.

## 0.17.1 - 2026-12-02

- Build and release rows use a split delete button. The main button deletes the output directly, and the trailing menu deletes the records and files. Failed records and records without output keep a single named button. The close-preview action appears only while a preview can be closed.

## 0.17.0 - 2026-12-02

- Create and adopt eligible Caddy static, redirect and reverse proxy websites from the console. Configure domains, IP addresses, listeners and HTTPS, verify the entrance, disable it, or roll back its configuration.
- Upload a static website ZIP or a single-page application package for isolated preview, publication and rollback. Themes can build a preview or deploy directly. Deployment status remains available after a refresh.
- The content library shows affected websites and their live input revisions, with per-site preview and deployment. Editors can compare article revisions and load a selected revision into the editor.
- Platform settings can test saved map and model configurations. Sign-in directs users to their administrator for a code, and audit entries link to related websites or tasks.
- Apply database migrations 0025, 0026 and 0029 and update the console, backend and Caddy control program together. Website entrance management uses the operating policy installed on the server.

## 0.16.0 - 2026-12-02

- Shorten the bottom scroll fade to 16px. Both edges fade in or out as the workspace scrolls, including after more articles load. Fix the extra column and off-center drag handles in Friends.
- Present API operations in a collapsible list. Expanded details use up to three columns according to the space available.
- Add permanent removal of completed build and historical release records and their files. File-only cleanup remains available. Active previews, live releases and referenced builds are protected.
- Administrators can remove unused theme versions and retry interrupted managed-package cleanup. Apply database migration 0024 with the new backend before updating the console.

## 0.15.8 - 2026-12-01

- Update the platform and FuyaoHomepage together. Site builds now prepare their inputs with the theme’s TypeScript entry point, and album tasks run its TypeScript indexer.

## 0.15.7 - 2026-12-01

- Keep the left icon rail and right-hand version capsule in place on narrow screens. Page tools stay on one row and respond to a vertical mouse wheel by scrolling sideways. The workspace scrolls vertically, wide tables scroll horizontally within their frames, and cards wrap to the available width.
- Shorten the top-bar blur and let the workspace keep consistent bottom spacing on long pages. Article column headers scroll with the rows.

## 0.15.6 - 2026-12-01

- Match the top and bottom scroll-edge blur to the reference gradient. The transparency slider now runs from 0% clear to 100% opaque at the edge and migrates saved preferences.

## 0.15.5 - 2026-12-01

- Fix AMap loading in the Places picker and album map. The SDK runs in a sandboxed frame, and its telemetry proxy returns validated JSONP with a JavaScript content type. Update the application and console together.

## 0.15.4 - 2026-12-01

- Align sticky table headers with their frames, preserve rounded table edges, and use consistent backgrounds and dividers for row headers. Batched-list footers use a single compact row.
- Move the theme registration hint into the toolbar. Expanded API operations use the full row, with two columns when space allows.
- Add platform settings for the public access page and personal controls for scroll-edge transparency and blur.

## 0.15.3 - 2026-12-01

- Use monospace for camera settings and coordinates. In the album list, give each setting, latitude, and longitude its own line.

## 0.15.2 - 2026-12-01

- The top and bottom edge blurs are more opaque: the bar's veil rises from 36% to 60%, the bottom edge's from 24% to 42%, and the bottom layers hold a stronger plateau of their blur.

## 0.15.1 - 2026-12-01

- Pinned list headers sat too low on desktop. The workspace scroller's top inset is now a spacer, so the column header and the list heading pin below the bar's blur zone, and a column header follows its pinned list heading.
- The bar's progressive blur is stronger: all five layers span the whole bar and end one after another below it instead of being cut off inside the bar.

## 0.15.0 - 2026-12-01

- Platform settings gains "Model access": the API format, base URL, model name and a write-only API key. Album photos get a one-click title, description and alt text, and articles a summary with tag suggestions; the result fills the form as a draft for the administrator to apply.
- The album page becomes a single list with thumbnail, title, photo ID, date taken, camera, settings and position; photos with a position are plotted on a map. The grid and gallery views and their motion are gone.
- The map picker reaches AMap through a same-origin proxy on the console backend, which fixes the picker in service-host mode.
- A list heading moves inside the frame and pins with the table header, the frame keeps its rounded corners, the stray header divider beside the expand column is gone, selected tabs get their shadow back, and the top blur covers the whole bar and a little past it.
- The list of deployable CI builds loads as soon as the updater starts instead of waiting for a manual check; batched lists load more through a button.
- An expanded operation on the API reference lays out in two columns across the row, and the catalog summary moves to the top bar.

## 0.14.0 - 2026-12-01

- Functional icons are driven by the Kubai Line motion engine: when the pointer enters the owning control or the control is activated, the icon plays its own effect on its layers and returns to rest; touch plays on activation only and reduced motion keeps it still.
- The top bar becomes a progressive blur: content scrolls beneath it, the opaque fill and divider are gone, and pinned table headers sit below the blur zone.
- Display settings becomes Platform settings and gains a map service for administrators that stores the platform library’s AMap browser key, service host and write-only security code. The Places map picker loads in the console and explains a missing service host.
- Platform updates separate the console from the application: the console sits behind its own pointer and can be updated or rolled back without restarting the service. The update log is monospace and scrolls with the page.

## 0.13.0 - 2026-12-01

- Present Friends and Places as tree tables. The online and offline friend groups share one frame and one set of column headings, new entries take the group chosen in the top bar, and dragging reorders within a group. City rows open onto their places, with edit, add-place and remove in a row menu. Albums drop the repeated page heading and show the photo count in the toolbar.
- Scroll the workspace edge to edge. On desktop the content scrolls under the top bar and reaches the window bottom, with a progressive blur at both edges; lists scroll with the page and keep their header below the top bar, and editor panes reach the window bottom.
- Load the next batch of posts, users and audit logs when the list is scrolled to its end. The footer keeps one height and shows the indicator while loading, then the loaded or total count. The per-load size option is removed.
- Sync the management console design and interaction guide with its 2026-11-30 revisions.
- Align the code structure with the robot platform: pages follow the route paths, frontend suites live in the repository `tests/` directory, and the backend `httpapi` splits into an entry point, `server`, `httprequest` and `ui`.

## 0.12.2 - 2026-11-30

- Move the sidebar toggle to the left edge of the top bar and keep the brand in the sidebar. Balance Chinese group headings in the icon rail and distinguish the site heading from its overview link.
- Keep the shell in place as routes update the sidebar, page actions and workspace. Limit page fades to the desktop workspace and use in-app links for error recovery.

## 0.12.1 - 2026-11-30

- Use Temporal across the management console. Browsers load the compatibility code only when native Temporal is unavailable.
- Preserve nanosecond ordering in tables and audit ranges, while retaining existing date display patterns and date-picker behavior.

## 0.12.0 - 2026-11-30

- Display settings can schedule the built-in snowfall effect by priority, holiday, season, daily hours or a one-time range. Six-way branched flakes vary independently. Pause or resume snowfall from the top bar.
- Align the expanded sidebar and icon rail on a fixed icon axis, with an optional hover expansion. Narrow screens switch between a top menu and a left rail. Button groups, tags, switches and reorderable tables follow the updated management console guide.
- Preserve results during temporary refresh and preview failures. Discard cached results when the authorized scope or query changes. Use Temporal for schedule evaluation, calendar dates, time zone conversion and audit range filtering.

## 0.11.0 - 2026-11-29

- Reworked the management shell with link-based navigation, a fixed icon rail, an account menu in the sidebar footer and a fixed version control at the far right of the operation bar.
- Rebuilt Places, Albums and Friends around location lists, photo uploads and reorderable records. Drag with a pointer or keyboard, or choose a destination directly.
- Reorganized the theme catalog, platform updates, API reference, display settings, audit logs and user management. Tables expose row details and distinguish empty results, refresh failures and current task status.

## 0.10.2 - 2026-11-28

- The operation bar's version popover follows the capsule's position as it opens and closes. It can reverse mid-animation and respects reduced motion.
- Standalone lists share one frame around their tables and pagination. Cards, list frames and overlays use continuous corners where supported.
- The category, tag, media and account detail tables expose their scroll regions to the keyboard. Scroll fades respect reduced motion.

## 0.10.1 - 2026-11-24

- The sidebar follows the robot platform: the card with site counts, and with a site's slug and role, is gone, and a site scope heads its menu with the site name. Row height, icon slot, glyph and brand row match the platform.
- The icon rail is the expanded sidebar's first 52px, so entries no longer move between the collapsed sidebar, the expanded sidebar and the floating menu.

## 0.10.0 - 2026-11-24

- Desktop sidebar modes: expanded (208px), icon rail (52px) and hidden, saved per browser. The rail keeps icons and group titles of up to two lines; hovering or focusing it floats the complete menu, and Escape dismisses it. The hidden mode restores from the left end of the operation bar.
- Display settings offer a personal content background: 90% of the theme background mixed with 10% of the chosen color.
- Shared controls follow the robot platform at commit `7ddbaf0e`: status tags wrap and mix into the surface behind them, loading states carry a label by default, the primary button has a press scale, interface headings use a 20px and 16px scale, and workspace and table scroll fades ease in and stop under forced colors.
- A page change cross-fades from the outgoing page to the incoming one; tab and filter changes, replace navigations and reduced motion switch instantly.
- Inputs and selects are 34px high on desktop screens, and form grids keep at most two columns with a 20px gap.
- The top bar's version bubble morphs open from its capsule and back on close; Escape closes it and returns focus to the capsule.
- From a 720px container the operation bar is a single row: the page area scrolls sideways under a vertical wheel or trackpad scroll, with a fade at each edge that still hides content, while navigation and the session controls stay in place. Narrower containers keep two rows.
- The sign-in and passkey pages carry a continuous aurora background that can be paused and stays still under reduced motion.
- Frontend relative imports point only at the same or a lower layer, and a test keeps the page registry aligned with the navigation metadata.
- A page that fails to render reports the error inside the workspace with a retry, while the sidebar, operation bar and session stay mounted.
- Signing out with unsaved changes asks for confirmation before the session is cleared.

## 0.9.4 - 2026-11-22

- Browse albums in a photo grid, sortable list, or horizontal gallery. Switch years, search photos, preview thumbnails and upload several originals at once.
- Set covers and edit photo details from the gallery. Keep local edits when switching views or merging concurrent changes. Album thumbnails follow the existing content permissions. Photo cards add a staggered entrance and CSS book turn. The horizontal gallery supports keyboard navigation and a static grid for reduced motion.

## 0.9.2 - 2026-11-21

- Share batch loading across posts, user management, and operation logs. Scope automatic loading to each table, ignore expired observer callbacks, and make table scrolling keyboard-accessible.

## 0.9.1 - 2026-11-16

- Resolve frontend dependencies from compatible version ranges without an npm lockfile; update the installation, CI and version synchronization workflows.

## 0.9.0 - 2026-11-15

- Store blog articles, categories, tags and images in PostgreSQL. The first startup imports existing content and preserves publication paths and unmodeled frontmatter; builds generate private Markdown and media snapshots.
- Use a stable article ID and an editable, scope-unique slug. The article list displays its categories and slug; category and tag management have dedicated routes.
- Rename or remove tags and their article references in one transaction, including Unicode names. The split editor and preview now have matching heights.
- Requires database migration `0021` and a backup before the operator-controlled upgrade. Application rollback to the previous file-based version is unavailable; published website releases remain unchanged.

## 0.8.1 - 2026-11-15

- Fixed the Markdown editor width and synchronized split-view scrolling and cursor position. Expanded the formatting toolbar.
- Unified refresh and retry actions and made the recovery-code form optional on initialized installations.

## 0.8.0 - 2026-11-15

- Added a responsive blog editor with Markdown preview, formatting controls, in-page anchors, a generated table of contents and a unified taxonomy workspace.
- Stored blog images in PostgreSQL, adopting existing scoped images automatically and freezing them at their public paths for builds. Schema migration `0020` is required; database backups include these images.
- Added UTC article timestamp storage, configurable display time zones and formats, continuous table loading, and three-state sorting. The top bar now groups page controls and update checks use notifications.

## 0.7.0 - 2026-11-15

### Added

- GitHub CI release bundles containing the Linux application, frontend and independent update supervisor, with exact commit/run identity and per-file SHA-256 verification.
- Administrator platform updates page: check successful builds, deploy a selected version, switch main/dev channels, configure automatic updates and pinning, restore the previous verified program, and follow persistent task receipts and logs.
- Root-owned systemd update supervisor, fixed Unix-socket proxy, database/configuration backup before activation, running-commit health checks, failure rollback and interrupted-switch recovery.
- One version synchronization command for npm manifests and the default Go build version; optional real-theme integration remains independently selectable.

### Changed

- Production application updates consume CI-built packages instead of compiling source on the server. Automatic activation requires an unchanged database schema.

## 0.6.1 - 2026-11-14

### Changed

- Status colors now follow the day/night palettes: the antd success, warning and error base colors derive from the theme palette, so badges, progress and alerts no longer render with light-mode values in dark mode.
- Token cleanup: removed CSS variables that were defined but never consumed (`--good`, `--danger`, `--elevated`, `--primary-fill`, `--motion-fast`, and others), merged `--surface-high` into `--surface`, and routed radii, font sizes and spacing through the existing tokens. Dropped CSS overrides that duplicated antd component tokens (table header and hover backgrounds, Segmented track background) and the hand-written dropdown shadow.
- The top-bar user menu presents identity and passkey state as non-interactive group captions instead of disabled menu items; the user button drops its redundant tooltip.

### Fixed

- Site lists no longer show an unrelated configuration-source string in the visibility and setup columns for Caddy sites; they show a dash instead.
- The releases page consolidates disabled-state explanations on the publish button (viewer role, no publishable build) instead of permanent alert banners; publish-failure toasts map stage names and missing items to readable copy; the release status column uses a dedicated label.
- Builds no longer confirm "new build" through a Popconfirm; failure stages render mapped copy; the ID and actions columns carry proper titles.
- Album alt-text states use themed status tags; move-up, move-down and remove buttons gained accessible names; the edit dialog aligns with the shared form styles; empty states use Empty.
- Friends and footprints remove buttons are unified as "Remove"; footprint field placeholders and labels moved into the locale files so the English UI no longer leaks Chinese text; text inputs gained aria-labels.
- Post slug and body labels and the categories placeholder moved into the locale files; the actions column carries a title.
- The theme catalog shows the registration command itself instead of a hover-only hint; the account page states the username rules once instead of tooltip plus repeated line; API catalog rows no longer duplicate the version note shown in the expanded details.
- The content-sources disclaimer is a quiet line instead of an alert; the overview theme panel is renamed "Theme and delivery"; the site detail page drops the entry-point panel that duplicated the sidebar, folds timestamps into the state panel, and adds a loading state to setup retry.
- Locale cleanup: removed 15 unreferenced keys, aligned status and role label granularity and casing between locales, and rewrote the initialization copy as positive steps.

## 0.6.0 - 2026-11-13

### Added

- Independent platform blogs, albums, places and friends, with per-site platform or independent source selection and real content statistics.
- Directory-backed managed static websites can select registered themes, edit theme parameters and full website configuration, build, preview and publish through explicit workspace capabilities.
- Equivalent Caddy source registration and root-sealed theme publication, preserving complex site rules and coordinating activation with database commit and failure compensation.
- Latest daily Cloudflare statistics from an operator-bound existing read-only source, with explicit cache status and unavailable states.
- Operator real-data import, independent content scopes and frozen media tasks (migrations 0018 and 0019).

### Fixed

- Caddy deep links remain available across content modes. Native Caddy sites display real release status without legacy visibility/edge controls.
- Preview and publication serve the same frozen images and album media; production never falls back to live content. CI previews retain bundled artifacts.
- Website configuration preserves unmodeled YAML fields and exposes previously missing service and URL fields.
- Protected management endpoints are explicitly excluded from website conversion.

## 0.5.0 - 2026-11-13

### Added

- Separate platform-managed websites and Caddy inventory on the home page, with the Simple Icons Caddy brand mark.
- Convert operator-approved static websites with real directories to platform configuration management while preserving their original rules and contents.
- Persisted Caddy drafts and applied history, exact-revision validation, controlled deployment and rollback through an independent root-owned capability. Strong ETags, source-drift checks and administrator/owner authorization protect changes.

### Fixed

- The Caddy page now performs explicit configuration actions instead of only displaying inventory metadata.
- The platform-home sidebar button has symmetric vertical spacing, retaining the reference console's alignment.

## 0.4.0 - 2026-11-13

### Added

- Real Caddy inventory synchronization, per-site type and permission boundaries, and static/redirect configuration views; existing complex source rules stay read-only.
- Platform API directory adapted from the reference console; authoritative contract renamed to `contracts/openapi/openapi.yaml`.
- Independent-host path previews with revocable leases, TLS-port mapping, and hardened HTTPS cookies.

### Fixed

- Closing a preview wins over pending issuance, and old leases cannot reopen it.
- Logs and sidebar reuse reference component calls and CSS; group headings align with icons.

## 0.3.0 - 2026-11-13

### Added

- Full administrator user management: account creation and once-returned registration/recovery codes, profile and platform roles, lifecycle controls, per-site access, active-session management and passkey revocation.
- Persistent operation/authentication audit (migrations 0014 and 0015), with operator, operation, outcome, keyword and time-range filters, pagination and canonical account/change/credential detail. Account changes and their success event commit atomically; secrets and request bodies are excluded.
- Console appearance settings adapted from the reference platform: light/dark/system modes, twelve accent presets, custom colors, reset, legacy-preference migration and synchronized tabs.

### Fixed

- Sidebar actions and menus share icon/text alignment and consistent horizontal insets; site workspaces explicitly label the platform return action.
- Credential revocation rechecks the exact verified key at session insertion, preventing late verified assertions from recreating sessions. Account/query generation guards prevent stale administrative data and codes from appearing after an account switch.
- Closing a once-returned-code dialog immediately unmounts its contents.

## 0.2.1 - 2026-11-13

### Fixed

- Site-configuration loading no longer changes the hook count and crashes with React #310. Header hooks remain unconditional; failed loads and route errors offer recovery actions.
- Layered antd styles restore the reference console's shared CSS precedence. Sidebar regions, top bar, Lucide icons and compact tables reuse the reference implementation; the platform-home action no longer duplicates a menu entry.
- Locale changes update page text without losing drafts. Configuration saves lock editing and install canonical server values. Site-list caches reject previous-account responses.
- Settings-view tests unmount explicitly, canceling delayed antd updates before the test environment closes.

## 0.2.0 - 2026-11-13

### Added

- Account-management backend foundation: platform admin/member roles,
  guarded account lifecycle and onboarding codes, credential revocation,
  and last-administrator and active-site-owner protection. The management
  HTTP/UI and audit-log feature remain pending.
- Route-aware `Fuyao Manager - <page>` titles and a shared SVG favicon for
  the console and independent public entrance.
- Self-service account rename: `PATCH /api/v1/account/profile` renames the
  caller's own account atomically (a collision answers 409
  `username_taken`); an account-settings page is reached from the account
  dropdown, and passkeys and login codes keep working across the rename.
- Run-isolated deployment default: with `FUYAO_ADMIN_DEPLOYMENT_ENABLED`
  off (the default), sites, content, builds, and private previews work
  while publishing, rollback, visibility changes, and Caddy applies answer
  `503 deployment_disabled`; the edge status reports enabled/isolated
  facts and the live-pointer state.
- Deterministic runtime roots: the repository root is discovered upward
  from the working directory (or configured explicitly), the three runtime
  roots must resolve to independent real directories, and provisioning
  never overwrites existing site files.

### Changed

- Platform home and site overview now have separate fixed sidebar actions;
  generic sidebar components and shared surfaces reuse the robot console
  patterns.
- Closing a preview revokes its tokens, stops its listener, releases its
  port, and ends its page lifecycle. Instance-specific probes prevent an
  old page from surviving port reuse; preview service-worker registration
  is blocked.
- Session handling: a business-request 401 expires the stale session at
  the client boundary so routing reaches the login screen; ceremony
  failures and network errors never sign the user out, and generation
  guards keep stale responses from overwriting a newer login.
- Console surfaces were aligned with the shared console patterns (panel
  anatomy, table and control density, single-surface tables), and the
  public static page is retitled "Fuyao Manager - 访问说明" with a
  same-origin favicon.

## 0.1.0 - 2026-11-12

### Added

- Project split: FuyaoManager extracted from FuyaoHomepage with the
  platform development history preserved (`docs/SOURCE_MIGRATION.md`
  records the extraction and the commit mapping).
- Standalone layout: `backend/` (Go module
  `github.com/skyrocketingHong/FuyaoManager/backend`), `frontend/`
  (`fuyao-manager-frontend`, own lockfile), `contracts/` (management
  OpenAPI + authoritative theme contracts), `deploy/fuyao-admin/`, and
  bilingual root documentation.
- Bundled contract default: `serve` resolves `contracts/theme` from the
  repository root when `FUYAO_ADMIN_THEME_CONTRACTS` is unset.
- Runtime data roots default to `<repo>/data/{builds,sites,releases}`
  instead of the former in-repo theme working tree.
- Production builds seed an empty site favicon directory from the theme's
  own `static/favicon` inside the task's verified source copy.
- Bundled contract-valid fixture theme (`backend/internal/httpapi/testdata/theme`)
  powering catalog, selection, registration, publish-pipeline, and
  recovery tests without a theme checkout.
- Cross-repository real-theme integration entry: `FUYAO_TEST_THEME_ROOT`
  activates the six real-Node-build tests; CI gains a manual
  external-theme integration job.

### Changed

- Console branding, OpenAPI title, and documentation renamed to
  FuyaoManager; the `fuyao-admin` CLI binary, `FUYAO_ADMIN_*` variables,
  service name, and deployment paths are unchanged.

### Compatibility

- Database schema and migrations unchanged; theme identity
  (`fuyao-homepage`, `node22-sveltekit-static`) and contract protocol
  identifiers unchanged.
