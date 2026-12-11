# Chapter 03: Admin console tour

A text-only, numbered-steps tour of the Keycloak admin console's main areas, using the `keycloak-demo` realm already built up by [Chapter 01](../01-realms-and-clients/README.md) and [Chapter 02](../02-auth-flows/README.md). No screenshots — the console UI shifts between versions and screenshots go stale; follow along on the live console in another tab instead.

## Setup

Bring up the stack from the repo root (see the [root README](../README.md#quickstart) for the full Quickstart):

```
podman-compose up -d
```

Open http://localhost:8080/admin and log in with `admin` / `admin`. Switch the realm selector at the top of the left sidebar from `master` to `keycloak-demo` before starting the tour.

## 1. Realm settings

Left sidebar → **Realm settings** (under the "Configure" section).

- **General** tab: realm name, display name (`Keycloak Feature Quick-Start`), enabled toggle.
- **Sessions** tab: default SSO session/token lifetimes — controls how long the sessions you'll see in step 6 stay alive.
- **Tokens** tab: default access token lifespan and refresh token settings — these are what shaped the token lifetimes you saw in Chapters 01 and 02's decoded tokens.

## 2. Clients

Left sidebar → **Clients** (under "Manage"). You'll see the three clients built up so far:

- `demo-basics-client` — public, Direct access grants only. Used in Chapter 01 to fetch inspection tokens, and in Chapter 02 as the Direct Grant/ROPC example.
- `demo-spa-client` — public, Standard flow with PKCE required. The Chapter 02 Authorization Code + PKCE client.
- `demo-service-client` — confidential, service accounts enabled. The Chapter 02 Client Credentials client.

Click into `demo-spa-client` → **Settings** tab and note *Standard flow* is on while *Direct access grants* is off — the opposite of `demo-basics-client`. Click into `demo-service-client` → **Credentials** tab to see where its client secret lives (the one set in `realm-exports/keycloak-demo.json`).

## 3. Users

Left sidebar → **Users** (under "Manage").

- Click `alice` → **Role mapping** tab: see `demo-admin` and `demo-user` assigned directly.
- Click `alice` → **Credentials** tab: see her password credential (set, not temporary).
- Click `bob` → **Groups** tab: see membership in `/demo-group`. Note `bob` has no entries on his own **Role mapping** tab — his `demo-user` role comes entirely from the group (confirmed in Chapter 01).

## 4. Roles

Left sidebar → **Realm roles** (under "Manage"). See `demo-admin` and `demo-user` listed. Click `demo-user` → **Users in role** tab: both `alice` and `bob` appear here — `alice` because it's assigned directly, `bob` because group membership counts toward this view too.

## 5. Groups

Left sidebar → **Groups** (under "Manage") → `demo-group`.

- **Role mapping** tab: `demo-user` is mapped onto the group.
- **Members** tab: `bob` is listed (group membership, not a direct role).

## 6. Sessions

First, produce a session to look at — reuse the Direct Grant request from [Chapter 01](../01-realms-and-clients/README.md#2-confirm-rolegroup-membership-shows-up-in-a-token):

```
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d client_id=demo-basics-client \
  -d grant_type=password \
  -d username=alice \
  -d password=alice-password > /dev/null
```

A password-grant token request creates a real user session even with no browser redirect involved. Now in the console:

- **Clients** → `demo-basics-client` → **Sessions** tab: `alice`'s session appears, with her user ID, IP address, and session start time.
- **Users** → `alice` → **Sessions** tab: the same session shows up here too, scoped to the user instead of the client.

**Expected result**: the session you just created via curl is visible in both places — the console's session views reflect real backend sessions, not just browser-based logins.

## 7. Events

This realm has event logging enabled by default (`eventsEnabled`/`adminEventsEnabled` in `realm-exports/keycloak-demo.json`) — no manual enabling step needed. Left sidebar → **Realm settings** → **Events** tab → **User events config** confirms *Save events* is on and `jboss-logging` is configured as a listener (so events also show up in the Keycloak container logs).

- Left sidebar → **Events** (under "Manage") → **User events** tab: find the `LOGIN` event for `alice` from the request you just ran, with her user ID, client ID (`demo-basics-client`), and IP address attached.

**Expected result**: a `LOGIN` event appears for every token-issuing request, including Direct Grant — not just browser-based Standard Flow logins.

## Cleanup

```
podman-compose down
```
