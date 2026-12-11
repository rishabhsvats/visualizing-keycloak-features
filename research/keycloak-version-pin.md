# Research: Keycloak version to pin

Resolves: [Research: pin Keycloak image version](https://github.com/rishabhsvats/visualizing-keycloak-features/issues/2)

## Decision

Pin the project's `quay.io/keycloak/keycloak` image to **`26.8.2`** (not `:latest`), the latest stable release as of 2026-12-11 (security-fix release published 2026-11-05).

Compose snippet:

```yaml
image: quay.io/keycloak/keycloak:26.8.2
```

## Release timeline (26.x line)

- 26.4 — 2025-09-30
- 26.5 — 2026-01-06
- 26.6 — 2026-04-08
- 26.7 — 2026-07-09
- 26.8.0 — 2026-10-01 (feature release: OID4VCI/OID4VP digital wallet credentials, SCIM user-provisioning API, stateless multi-cluster deployment, automatic index creation)
- 26.8.1 — 2026-10-13
- 26.8.2 — 2026-11-05 (latest, security fixes)

Source: [GitHub Releases — keycloak/keycloak](https://github.com/keycloak/keycloak/releases), [Keycloak Downloads](https://www.keycloak.org/downloads)

## Changes relevant to this project's chapters

Pulled from the [Keycloak Upgrading Guide](https://www.keycloak.org/docs/latest/upgrading/index.html) (26.x line, since this is a greenfield project the only thing that matters is what the 26.8.2 behavior actually is, not migrating from an older version — but these are worth knowing since they shape what each chapter should expect):

**Admin REST API / kcadm.sh (chapters 01, 06 use `kcadm.sh` directly):**
- Protocol-mapper CRUD via Admin REST now requires realm-management permission, not just client-management (26.8.2).
- Service-account tokens calling the Admin API need a `kc-admin-api` client scope/audience (26.8.2) — relevant since chapter 02's client-credentials demo and any scripted `kcadm.sh` calls must use a client with that scope, or `kcadm.sh`'s own default credentials flow (which already handles this).
- `GET` client endpoints mask secrets unless the caller has `manage-clients` (26.8.0) — don't rely on reading secrets back with a view-only admin.
- `kcadm.sh update identity-provider/instances/<alias>` fails with 400 if you change destination fields (clientId, tokenUrl, tenantId) while keeping a masked secret — chapter 05's broker setup script must pass the real secret when changing these.
- kcadm.sh config files are now force-written with `0600` permissions on every credential write (26.8.0) — harmless for this project but explains permission-denied surprises if a script shares a config file across users.

**Realm-export (chapters 01, 02, 04, 05 extend the cumulative realm-export):**
- A `kc-admin-api` client scope is now auto-created per realm and assigned to `admin-cli`/`security-admin-console` — expect it to show up in the exported JSON; leave it alone.
- Disabled/removed clients no longer appear in `aud`/`resource_access` claims — relevant if chapter 02 demos disabling a client as part of the grant-type comparison.

**Identity brokering (chapter 05):**
- OIDC backchannel-logout tokens must always be signed (26.8.1) — the second ("external IdP") realm's client config must sign logout tokens or backchannel logout from chapter 05 will fail.
- Auto-link on login now requires verified email or Trust Email enabled (26.8.2) — the broker chapter's demo users need `emailVerified: true` in the realm-export, or enable Trust Email on the IdP config, or auto-link won't fire.
- `allowAdminRoleMapping` on IdP mappers defaults to `false` (26.8.0, CVE-2026-12388) — irrelevant unless the broker demo maps admin roles, which it shouldn't.

**LDAP federation (chapter 06):**
- Periodic sync interval bug fixed in 26.8.2: full/changed-user sync now runs at the *actual* configured period (previously ran at double the configured interval) — matters if the chapter's README gives a "wait N seconds for sync" instruction; use the real configured value, not double it.

**Authorization services / UMA (chapter 07):**
- Resource-matching URI normalization changed in 26.8.0 (matrix params, dot-segments, percent-encoding stripped, query/fragment ignored) — keep the `/documents` resource's URI pattern simple (e.g. exactly `/documents` and `/documents/*`) to avoid surprises from the new normalization.
- AuthZEN endpoints now require confidential-client tokens, not user tokens (26.8.0) — irrelevant since chapter 07 uses the standard UMA grant on `/token`, not AuthZEN.
- Fine-grained permissions v2: `view` and `manage` client scopes are now independent (26.8.2) — only matters for admin-permissions-on-Keycloak-itself, not the demo's own `/documents` resource, but worth knowing if the chapter also shows fine-grained admin permissions as a bonus.

None of these are breaking in a way that blocks the project's design (no change to the realm-export schema's shape, no removed Admin REST endpoints the chapters rely on) — they're behavioral tightenings to account for in exact client/scope/role configuration when each chapter is built.

## Sources

- [GitHub Releases — keycloak/keycloak](https://github.com/keycloak/keycloak/releases)
- [Release 26.8.2](https://github.com/keycloak/keycloak/releases/tag/26.8.2) (via release timeline search)
- [Keycloak Downloads](https://www.keycloak.org/downloads)
- [Keycloak Upgrading Guide](https://www.keycloak.org/docs/latest/upgrading/index.html)
