English | [简体中文](./CADDY_INTEGRATION_ZH.md)

# Caddy sites and preview entry

An operator-selected fixed read capability runs Caddy's own adapter. The platform parses the real JSON, registers sites and queues them for initial takeover when managed Caddy is enabled. Newly discovered sites belong to the synchronizing administrator; other accounts use explicit site memberships. The public HTTPS access page appears once as a site. Its public IP aliases, the private console and control subdomains do not appear as separate websites.

Inventory classifies static, redirect, proxy and other configuration, retaining hosts, listeners, recognizable document roots and redirect targets. Composite configurations are never reduced to a lossy template. Missing source routes are marked absent rather than deleting authorization/history. Imported private/ready values are registration metadata, not network reachability or health claims.

The platform home separates managed sites from Caddy inventory. The platform can create static, redirect and reverse-proxy entrances and acquire simple websites from an authorized source directory. Static sites with complex rules can retain a separately registered immutable template. Acquisition records the existing settings and site identity. Eligible live static sites switch serving directories after their snapshot is published. See [Self-service website entrances](#self-service-website-entrances).

For registered sources, the configuration page separates saving a draft, validating the exact revision, deploying it and restoring a previously applied revision. Strong ETags prevent stale edits; source digests detect operator changes. Compression, cache policy and baseline response headers are finite settings, individually enabled by the operator. Preserve keeps the complete original rule set, including shared snippets. Arbitrary Caddyfile text, filesystem paths, upstreams and commands are never accepted from HTTP. A failed apply restores the last good source and reports failure. Root-owned plans and original revisions are kept outside the application account's reach; HTTP returns only safe settings and revision metadata.

Website source kind and workspace capabilities are separate. Adopted static websites can select platform content and registered themes; selecting a theme enables its configuration, builds and isolated previews. Redirects and proxies retain their Caddy surfaces. Backend guards use the same capability boundary as navigation. A Caddy file_server alone does not identify a registered theme. See [content and publishing workflows](./CONTENT_WORKSPACES.md).

The manager runs as an ordinary user. Only root-owned, argument-free helpers are granted; source control uses a separately installed root-owned binary with bounded JSON on stdin. Caddy validates and reloads as caddy, without a general root shell. The Caddy admin API uses a filesystem-protected Unix socket. Mutations require a full administrator session, site ownership and CSRF, rechecked in the database transaction. Raw configuration and certificates are not exposed over HTTP. `FUYAO_ADMIN_CADDY_MANAGEMENT_ENABLED` independently enables source deployment for registered sites; the theme publishing switch can remain off.

Install the inventory sanitizer alongside the source controller: the snapshot helper emits a versioned safe inventory, not Caddy's complete JSON. In source-control deployments, revoke the old arbitrary-snippet write permission and generic apply sudo grant. Master files, source templates and controller binaries remain root-owned. Applying a revision checks the running Unix-socket configuration before and after reload; an unchanged source digest alone is insufficient because a preserve-only apply can create a new root revision. If the database commit was interrupted after Caddy applied the change, the controller matches the previous revision, validation receipt or rollback target and effective settings. Retrying the same deployment or historical rollback in the UI records that verified result. Other source drift or uncertain runtime state blocks changes pending operator reconciliation.

Preview URLs use `https://preview.manager.fuyaoskyrocket.ing/formal-host/original-path?lease=short-capability`, falling back to the site slug when no formal hostname exists. This separate HTTPS host receives no manager-session cookie. A controlled wrapper embeds unchanged artifacts on a separate HTTPS port, preserving production routing semantics. JavaScript is not rewritten and publishing base paths are not changed. An operator-configured port offset separates TLS listeners from site publication ports.

Closing cancels pending issuance, revokes grants, stops backend listeners and releases allocations. Reload only reauthorizes the same active incarnation; closed wrappers return 410 and cannot recreate it. Caddy maps closed upstreams to non-cacheable 410. Preview access logging is skipped and default logs filter request URIs and headers so capabilities are not retained.

HTTPS session/auth-transaction cookies use `__Host-`, Secure, HttpOnly, Path=/ and no Domain. Legacy names and duplicate authentication cookies are rejected. Existing users sign in again after upgrade; account and passkey records remain intact. HTTP localhost development stays compatible.

The API page reads authenticated `GET /api/v1/openapi`, backed by `contracts/openapi/openapi.yaml`. It displays only declared version/authorization metadata.

## Source-controller installation

Build `./cmd/fuyao-caddy-control` and `./cmd/fuyao-caddy-inventory` from `backend/` for the server architecture. Install both binaries as root-owned files under `/usr/local/libexec/`, and the matching wrapper scripts from `deploy/fuyao-admin/` under `/usr/local/sbin/`. The application must not be able to replace any ancestor directory. Grant sudo only for the zero-argument `fuyao-caddy-control` and `fuyao-caddy-snapshot` wrappers; remove the legacy generic apply grant and application write ACLs on imported Caddy fragments. Validate sudoers with `visudo -cf` before installation.

Under the per-site template policy each eligible site has one root-owned registration at `/etc/fuyao-caddy-control/sites/<sourceKey>.json`. Use the inventory's exact source key, not a domain-derived guess. The record contains `siteKey`, `kind: static`, `staticRoot`, `masterFile`, `sourceFile`, `baseTemplate`, `masterTemplate`, `initialDigest`, `capabilities` and `preserve`. All paths are operator-controlled. `staticRoot` must exist; source/template/master files must have trusted owners and unwritable parent directories.

Extract the complete existing host block without simplifying it. Replace that block in the master with an absolute import of its protected source file. Keep shared snippets and other hosts intact. The immutable base template substitutes only the enabled `__FUYAO_COMPRESSION__`, `__FUYAO_CACHE_CONTROL__` and `__FUYAO_SECURITY_HEADERS__` slots. `preserve` stores their exact original fragments; rendering all three preserve values must equal the original source byte for byte. The master template substitutes exactly one `__FUYAO_SITE_SOURCE__` marker. Before changing live configuration, compare complete adapted configurations; approve only the additional automatic hide paths of protected configuration files and reject every other difference.

Caddy needs read/traverse access to live source and validation-work files; it does not need write access. Keep registration/templates and `/var/lib/fuyao-caddy-control/` inaccessible to the application. The controller uses the fixed `/run/caddy/admin.sock` endpoint and the daemon's environment to avoid losing parse-time secrets. Enable the independent source-control setting only after these checks. Changing the master template or other imported configuration invalidates existing validation plans and may require operator reconciliation.

The sudo helper inherits the application's filesystem namespace. With `ProtectSystem=full`, allow only the root-owned source directory through `ReadWritePaths`; Unix ownership must still deny writes by the application user. Keep templates and executables read-only. A successful root-shell operation does not verify the service namespace: exercise deployment through the real authenticated management API.

## Application subconfigurations

Platform administrators edit delegated fields under `apps` in **Operations → Caddy configuration**. Use the form generated from the installed JSON Schema or switch to JSON. Objects merge recursively and arrays replace a whole setting. Clear a field to inherit the source. Loading previous settings only changes the draft. Validate, compare active and proposed settings, then confirm **Apply configuration**. The controller records a receipt after checking the runtime. If the outcome is unclear, refresh the receipt before another submission.

### Initial setup

1. Back up the Caddyfile and imports, Caddy storage and autosave file, unit, policy and controller state. Check that the live configuration matches the source adapted as the service user. Preserve the old unit, executable and ACLs. Use a protected Unix admin socket.
2. Install the matching controller and snapshot wrapper. Verify that the service account can read the socket and that `/usr/bin/curl` is present. The trusted helper pipes the complete document into the inventory sanitizer. Revoke legacy generic apply grants to prevent a bare Caddyfile reload from replacing app overrides.
3. Adapt the [policy example](../deploy/fuyao-admin/caddy/apps.example.json) to the actual master file, installed modules and server names. Install it as root at `/etc/fuyao-caddy-control/apps.json`. The example name `srv0` has no implicit site identity. Each object must declare `properties` and `additionalProperties: false`. Delegate only public administrator-editable booleans, strings, numbers and scalar arrays. Keep private keys, credentials, admin endpoints, paths, listeners, upstreams and routes out. New settings and apps of these types need only a policy change. Operators still install modules. Clear applied overrides before withdrawing permission.
4. Check that autosave is enabled and the saved file matches live state. Adapt the [service override example](../deploy/fuyao-admin/caddy/apps-resume.conf.example) to preserve existing startup arguments and enable `--resume`. Restart in a maintenance window and verify the service account, active configuration, listeners, sites and console. Without persistence and resume, only validation is available. Enable source management as described above and exercise validation, application, readback and restoration in an authenticated console.

### Apply and recover

The controller shares the site deployment and binary upgrade lock. It compares the running configuration with the adapted source plus active overrides. Each write checks the strong console ETag, active administrator session and CSRF token. The Caddy service user validates the full candidate. The controller sends `PATCH /config/apps` with the ETag from `GET /config/`, then reads the entire configuration back. The browser never receives the complete configuration, private fields or Caddy admin ETag. Site changes and upgrades compose the same overrides.

The controller atomically stores current and previous overrides and an unsettled change in `/var/lib/fuyao-caddy-control/apps/state.json`. After interruption, reopening the app page checks the old and proposed states. If neither matches, stop writes until an operator reconciles the configuration. Before downgrading the controller, clear the overrides and verify the result, then restore the source, launch mode, policy and state together. Resolve storage pressure or autosave failures before deploying again.

[Caddy admin API](https://caddyserver.com/docs/api) · [Native JSON](https://caddyserver.com/docs/json/) · [Startup recovery](https://caddyserver.com/docs/command-line#caddy-run)

## Public page source registration

Follow the [public page site deployment](../deploy/fuyao-admin/README.md#public-page-site) to install the built-in resources and import the dedicated public source. Use the source key for the static `manager.fuyaoskyrocket.ing` route listening on `:443` with document root `/srv/fuyao-admin/static-page`. The private vhost with the same hostname remains in its independent, operator-controlled source.

Build `./cmd/fuyao-caddy-register` from `backend/` and install it for direct root use. Do not grant this binary to the service account. Run the following with the exact source key from the safe Caddy inventory.

```bash
fuyao-caddy-register --site-key '<public-https-source-key>'
fuyao-caddy-register --site-key '<public-https-source-key>' --apply
```

The first command adapts the public source independently to verify its public listeners and IP aliases, then compares the full configuration before and after extraction. Import the source by its exact path and keep its `fuyao_manager_public_static` snippet in the same file. The apply step registers the source with `kind: public_page` and reloads it after validating the complete configuration. Do not proceed if the dry run fails. Open the site's Addresses and routes page to adopt the registered source and use the existing draft, validation, deployment and rollback workflow. The public policy grants HTTPS compression only. The allowlisted paths, required response headers and direct HTTP aliases remain fixed, and this site has no theme publication capability. Publishing a content edit does not require a Caddy reload.

## Self-service website entrances

A platform administrator who owns a site can choose static hosting, redirection, or reverse proxying when creating it. Each new entrance starts disabled. In **Addresses and routes**, enter website hostnames or IP addresses, select a listener and specify the redirect status and destination or the named upstream. Save, validate, and deploy the draft to see the applied URL. Clear the entrance's enabled setting and deploy to stop serving it while retaining site data and history. Restoring a configuration revision can retain the current published artifact. Listener addresses must already exist on the host. DNS, firewall rules and public address mapping belong to their respective systems.

During initial setup, create an empty managed aggregate file and import its absolute path explicitly at the top level of the master Caddyfile, for example with `import "/etc/caddy/fuyao-entrances/managed.caddy"`. The master, aggregate, policy and parent directories are root-owned and Caddy can read its configuration. Save a host-specific policy as `/etc/fuyao-caddy-control/entrances.json`, then validate and reload the complete configuration as the Caddy service account.

```json
{
  "masterFile": "/etc/caddy/Caddyfile",
  "sourceFile": "/etc/caddy/fuyao-entrances/managed.caddy",
  "domains": ["*.example.org", "192.0.2.10"],
  "listeners": [
    {"id": "public-https", "ip": "192.0.2.10", "port": 443, "protocol": "https"}
  ],
  "upstreams": {"blog": "http://127.0.0.1:8088"},
  "adoptionRoot": "/etc/caddy/fuyao-importable",
  "adoptStaticRoots": ["/srv/www"],
  "releasesRoot": "/srv/fuyao-admin/data/releases",
  "buildsRoot": "/srv/fuyao-admin/data/builds",
  "sourceUid": 1234,
  "allowedThemes": ["fuyao-homepage"],
  "allowStaticPackage": true
}
```

Set `sourceUid` to the management service account's actual nonzero numeric UID. The listener IP `*` uses Caddy's default interface binding. Use explicit addresses for private entrances. Upstream IDs select fixed HTTP or HTTPS addresses with ports. Grant only services that websites are permitted to reach. Publication policy applies to static sites owned by this policy, with separate grants for theme IDs and website packages.

The management service uses the fixed zero-argument `fuyao-caddy-control` helper and independent `FUYAO_ADMIN_CADDY_MANAGEMENT_ENABLED` switch. Allow the managed source directory in the service's systemd filesystem namespace; grant the `adoptionRoot` directory only if enabling acquisition. Unix ownership still prevents application-account writes. The privileged helper replaces sources atomically. Keep the master Caddyfile, executables, and policy read-only.

Synchronize existing websites first. The platform can automatically acquire a single-site source file explicitly imported by absolute path from `adoptionRoot`. The helper checks the full disk and runtime configuration, the allowed hostnames and listener, and a simple static file server, fixed redirect, or approved upstream. Static roots must be under `adoptStaticRoots`. Sources may contain the basic directives for the relevant type plus an explicit interface binding. Configuration adoption preserves the site identity and original source file. Shared snippets, inline master blocks, glob imports, multiple sites per file, custom rules and management hosts retain their existing read-only or registered limited settings.

### Initial takeover and live static sites

On upgrade, install this release’s `fuyao-caddy-control` at the existing fixed root-owned path, retaining source policies and socket permissions. After database migration, the management service processes existing sites when managed Caddy is enabled. At startup, inventory synchronization uses the active administrator who most recently synchronized successfully, or the sole active administrator when none has done so. On multi-admin installations without an established inventory owner, an administrator performs the initial sync under **Websites**. Newly discovered sites enter the takeover queue. Each operation checks active administrator and site ownership again.

Sites covered by a registration or entrance acquisition policy first adopt their existing configuration. For eligible live sites with a single ordinary static root and static-package publication enabled, the controller reads the original tree as the Caddy account. The platform creates an immutable static build from that tree and verifies the complete tree digest, active configuration and release pointer before switching. Changes or access problems leave the current serving directory in place. **Addresses and routes** displays the reason and offers a retry. The original directory is retained and can be restored from **Deployments**. Completed takeover receipts survive a deliberate return to the original site.

The original site must have a nonempty `index.html` and fit the static-package file-count and size limits. Links, reserved files, additional media roots, protected routes and unverified configurations require operator attention. **Sync Caddy** retries blocked sites owned by that administrator. A site-level retry addresses only that site. Redirects and reverse proxies keep their existing targets while their entrance settings become managed.

Set `FUYAO_TEST_CADDY` to a Caddy binary to run isolated integration tests. The Go tests use temporary loopback listeners and an independent admin socket to verify creation, acquisition, actual HTTP responses, and rollback.
