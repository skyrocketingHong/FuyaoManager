English | [简体中文](./CONTENT_WORKSPACES_ZH.md)

# Content, websites and publishing

Select a website name to open its overview. Site settings keeps basic information at `/settings` and site profile, services and social links at `/config` and its tabs, relative to the site. Changing sources requires a separate build and publication. Shared content is read-only at the site. Open the platform library to edit it and use the sidebar to return to the site. Deployments groups themes and deployment records.

The platform content library owns blogs, albums, places and friends independently of websites. Its storage scope is not a website record. Full sessions may read the library; platform administrators may edit it. Blogs use PostgreSQL and digest ETags; other content retains its existing file or database storage.

Each managed website chooses platform or independent content separately for the four categories. Site members can read the resolved data. Shared data remains read-only in the site workspace and links to the platform editor; editors do not gain platform-write permission through a site or background media task. Switching sources changes only the mapping, guarded by its own revision ETag. Independent data and site configuration stay available when switching back.

New sites use the platform library for all four sources. Before upgrading, finish or cancel outstanding builds, publications and album processing in the old version. Follow the deployment guide to stop the service, back up the installation and migrate the database. Before accepting requests on first startup, the new version merges articles, revisions, taxonomy, media, albums, places and friends into the platform library. Conflicting contents at one public path abort the batch with the site and key in the log. Resolve the conflict and retry. The previous platform files remain under `.platform-transfer-v1` in the platform content root. Database rollback requires the matching pre-upgrade backup. Independent site files stay in their original directories. Transferred database articles are edited in the platform library.

For live theme sites the migration queues builds and deployments using the theme, parameters and site settings recorded in the current release. Activation requires a successful build and an unchanged live baseline. The deployment page shows the outcome, and previous releases remain available for rollback. Static-site takeover uses the directory that serves the live site.

The blog workspace stores articles, categories, tags and JPEG, PNG, WebP or GIF media in PostgreSQL. The first startup imports legacy data per content scope, retaining original frontmatter and category publication paths; duplicate slugs, unsupported files or changing source data stop the import. Article IDs remain stable and slugs are unique within a scope and editable; a changed slug affects the next build's URL. Tag renames and removals update vocabulary and articles in one transaction. Uploads never overwrite different bytes at the same path. Builds write database images into the frozen snapshot at their original URLs and fail on conflicting source paths. Database backups must include blog data. Each image is limited to 40 MiB, and a release's frozen media is limited to 512 MiB in total.

Article date-times are saved in UTC; date-only values retain their calendar date. Display time zone and date formats are browser preferences.

The Affected sites action lists the websites the current user can access that use the shared or site-owned source. It compares the saved content with the inputs held by each live release. Releases created before input revision tracking show an unknown result. Editors can compare the 100 most recent saved article revisions, load one into the editor, and save it against the current ETag. Rolling back a website switches its frozen release while the content library retains the editing copy.

Authorized users can open a build or deployment for a selected website from Affected sites. The task verifies the source and saved digest against the frozen inputs used by the build. Operators choose which websites to deploy after changing shared content. Album comparisons cover the editable metadata after indexing completes.

Managed static websites can accept a compiled ZIP containing `index.html` from Deployments. Choose the upload action for a regular website or a single-page application. A verified package appears in the build and deployment records and can be previewed in isolation or published. Authorized users can also save a selection and start a preview build or a persistent deployment from the website’s Theme page. If the site URL still has its initial loopback value, the production build uses the applied Caddy address in its private config copy. ZIP packages and theme builds use the same per-site release and rollback history. Eligible adopted sites can switch back to their preserved original directory while keeping their managed releases available in history.

```mermaid
flowchart LR
  Library[Platform content] --> Sources[Per-site source selection]
  Independent[Independent site content] --> Sources
  Config[Site configuration and registered theme] --> Inputs[Private task inputs]
  Sources --> Inputs
  Inputs --> Build[Frozen build and media]
  Build --> Preview[Revocable isolated preview]
  Build --> Publication[Registered root publication capability]
```

Source kind and workspace capabilities are separate. Managed redirects and reverse proxies can be edited under Addresses and routes. Protected management endpoints retain their existing access controls. Static sites created by the platform or acquired from authorized sources can select a registered theme, configure the theme and site profile, build and preview. Menus and API guards consume the same workspace model. Overview counts come from the selected content; no traffic numbers are invented when analytics is unconfigured.

Build creation freezes the source mapping. Execution exports a database blog snapshot and copies the other selected content and site configuration into the private task; theme preparation and album indexing cannot modify the library through the build. Blog images and album media are frozen alongside the artifacts. Preview serves those frozen files and rejects service-worker registration; closing a preview revokes leases and removes the wrapper frame. Old links do not start another origin.

The root-only `fuyao-caddy-register` tool verifies complete Caddy configurations and can register supported inline blocks or direct imports. It is not granted to the application through sudo. Publication requires an additional operator policy binding the site ID, allowed theme IDs and fixed path slots. The helper seals the selected release and media under root ownership, preserving unrelated routes, shared snippets and proxy rules. The activation bridge coordinates the database and running Caddy configuration; a failed or uncertain commit is compensated or blocks further changes. Configuration rollback changes settings while retaining the active website release; release rollback uses the publication workflow.

Simple static blocks receive a publication-only HTML fallback when the sealed theme contains `200.html`; missing static files and APIs remain outside that fallback. Complex rules require explicit operator review with `--preserve-routing`; directory access under a constrained `handle_path` is not assumed to support an entire theme website. Website conversion and preview remain distinct from a registered publication capability.

Optional Cloudflare statistics reuse a fixed loopback read source bound to one site. The overview displays the latest daily record and its date, preserving stale-cache status. It never sums daily uniques into a claimed deduplicated period count, and an unavailable source does not become a zero counter.

## Importing an existing website

`fuyao-admin import-content` is an operator command accepting `--source-config`, `--source-content` and `--source-favicon`. `--platform-root` imports the independent library; `--sites-root` and `--site-id` also import a site-owned configuration and content copy. Run it before the first new service startup, since existing destination scopes, including initialized empty libraries, are deliberately not overwritten. `--owner` can assign the imported trees to the service account when executed by root.

Only site.yaml, content.yaml, favicon and the posts/data/albums/images/wp-content trees are copied. Runtime state and secret environment files are excluded. Imports reject links, overlapping roots and changed source manifests; source directories are retained. After database blog migration completes, this command no longer accepts inputs containing a legacy posts tree. The site configuration preserves unmodeled YAML fields. Importing data does not itself select a theme, switch Caddy roots or publish a build.

Program release directories, platform data, website releases and root-sealed serving trees have different lifecycles. Retain database/configuration backups and the previous serving configuration during migration. Existing public-data and legacy services can continue independently; website edits use the new platform authority after publication.

## Albums and publication privacy

Drop or select JPEG, PNG or WebP files up to 40 MiB each. The queue sends two at a time and checks the name, size and modification time for duplicates. Processing continues after the server accepts a file. Reloading the tab checks receipts for the current account and library. Files are not persisted in the browser. Reselect files that never reached the server. Retry indexing for stored files, or rebuild the index and thumbnails if derivatives are missing.

The manager indexes camera settings and WGS-84 coordinates. The map converts positions to GCJ-02 for display. Filter by month, camera, lens and place name, then select photos to edit descriptions, location labels or visibility together. Apply changes and save the draft. Publishing is separate. Clear filters and column sorting before dragging photos into a different order.

New uploads hide location by default. You can share only a place name, include precise coordinates or exclude a photo from future builds. A build processes these images in its private copy, removing EXIF, XMP and IPTC while preserving approved capture fields, orientation and color profiles. JPEG copies use high-quality re-encoding. Convert multi-frame, high bit depth or unsupported formats to conventional still images first. Originals, legacy photos without a new policy and previous releases stay unchanged. Review text in the image itself and in captions for private details.

## Places and trips

Manage cities, places, categories and return visits in the location editor. For legacy `locations.json` or `footprints.yaml`, select the coordinate system, supply missing names and parent cities, resolve conflicts and review the preview. Apply changes and save. Exports include portable location fields only, excluding private identities and trip references. Import and export use [yaml 2.9.1](../frontend/public/licenses/yaml.txt) (ISC).

Save new places before opening Trips. Enter both names and dates, add stops in order, filter photos by UTC capture date, set their order and cover, and link articles that are not drafts. New trips start private. To include one in a future build, select the visibility option, apply and save. Removing a trip leaves the linked content intact. Each build resolves available records in its chosen libraries. Check broken links after a source change.

## Contributions and challenge calendars

Only the site owner can view and edit contribution channels in site settings. Enable, reorder and save channels before building a preview. Disabled channels, internal IDs and unrecognized management fields stay out of newly built sites. The console neither processes payments nor confirms receipt.

Administrators can select an enabled Apple Watch Challenge Radar feed in companion services, then switch between list and calendar views. Filter by name, date, status and the regions or workout IDs identified in the file. The preview retains the six-file ICS allowlist and adds no public page or file permissions.
