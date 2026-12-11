# Chapter 05: Identity brokering

Demonstrates Keycloak acting as an identity broker: a user logs into `keycloak-demo` by authenticating against a *different* realm — standing in for an external identity provider (Google, an enterprise SSO, etc.) — and is automatically provisioned as a `keycloak-demo` user, with one of her attributes flowed in from the external realm.

## Setup

Bring up the stack from the repo root (see the [root README](../README.md#quickstart) for the full Quickstart):

```
podman-compose up -d
```

Realm-exports now live in a `realm-exports/` directory (Keycloak's `--import-realm` imports every file it finds there), because this chapter needs **two realms** imported at once:

- `realm-exports/keycloak-demo.json` — the cumulative demo realm from Chapters 01-04.
- `realm-exports/external-idp.json` — a new, minimal realm, `external-idp-demo`, that exists only to stand in for an external IdP.

No manual setup step is required beyond `podman-compose up -d` — everything below, including a Keycloak 26.x behavioral requirement described below, is expressed declaratively in the realm-exports.

## What's in the realms

**`external-idp-demo`** (the "external" IdP):
- Client `broker-client` (confidential) — the client `keycloak-demo` uses to talk to this realm during brokering. Its redirect URI points back at `keycloak-demo`'s broker callback endpoint.
- User `carol` / `carol-password`, with a `division: External Partners` custom attribute.
- A protocol mapper on `broker-client` that exposes `division` as a token claim (`division`), so it's visible to whichever realm consumes `broker-client`'s tokens.

**`keycloak-demo`** (extended):
- An `identityProviders` entry, alias `external-idp`, pointing at `external-idp-demo`'s OIDC endpoints and using `broker-client`'s credentials. `trustEmail: true` is set — see "Keycloak 26.x gotcha" below.
- An identity-provider mapper, `map-division-to-department`, that reads the `division` claim from a brokered login and writes it onto the `keycloak-demo` user's `department` attribute — the same attribute Chapter 04's `demo-department` client scope exposes as a token claim.

## Keycloak 26.x gotchas baked into this chapter

Two behavioral changes in the Keycloak 26.8.x line would silently break this chapter if left unhandled (full findings: `research/keycloak-version-pin.md` on the unmerged `research/kc-version-pin` branch):

1. **Auto-link requires verified email or Trust Email** (26.8.2) — without it, first-login auto-provisioning of the brokered user doesn't fire. Handled here via `trustEmail: true` on the identity provider config, plus `emailVerified: true` on `carol`.
2. **Unmanaged user attributes aren't readable via Admin REST by default** (declarative User Profile) — the identity-provider mapper *does* write the `department` attribute onto the new user even if it's not a declared profile attribute, but without `unmanagedAttributePolicy: "ENABLED"` on the realm's User Profile config, the Admin REST API silently omits it from responses (console and `kcadm get` would show the same gap). `keycloak-demo.json`'s `components` block sets this explicitly so the attribute is visible, not just stored.

## Try it in the UI

Serve the SPA (`node app/spa/serve.js`) and the backend (`cd app/backend && npm start`), open `http://localhost:5173/#ch05`, and step through the wizard: it redirects you into `keycloak-demo`'s login page (click **External IdP Demo**, authenticate as `carol`/`carol-password`), shows the decoded `keycloak-demo` token on return, and finishes with a step confirming `carol`'s `department` attribute and federated-identity link via the Admin REST API — all proxied through the backend so the browser never holds the realm admin's credentials.

## Try it via curl

The shared sample SPA (`app/spa/`, from Chapter 02) already points at `demo-spa-client`, which allows login via any identity provider enabled on the realm — including the new `external-idp` broker.

1. Serve the SPA:

   ```
   node app/spa/serve.js
   ```

2. Open `http://localhost:5173` and click **Log in**. You'll land on `keycloak-demo`'s login page.
3. Instead of entering a `keycloak-demo` username/password, click the **External IdP Demo** button. You're redirected to `external-idp-demo`'s login page.
4. Log in as `carol` / `carol-password`.
5. You're redirected back to the SPA, now logged into `keycloak-demo` — the SPA shows a decoded `keycloak-demo` access token, proving the login completed against the *demo* realm even though you authenticated on the *external* one.

**Expected result**: a new `keycloak-demo` user named `carol` now exists, created automatically on first brokered login. Confirm via the Admin REST API (or the admin console, per Chapter 03):

```
TOKEN=$(curl -s -X POST http://localhost:8080/realms/master/protocol/openid-connect/token \
  -d grant_type=password -d client_id=admin-cli -d username=admin -d password=admin \
  | python3 -c "import json,sys;print(json.load(sys.stdin)['access_token'])")

curl -s "http://localhost:8080/admin/realms/keycloak-demo/users?username=carol" \
  -H "Authorization: Bearer $TOKEN"
```

The returned user has `"attributes": {"department": ["External Partners"]}` — the `division` attribute from `external-idp-demo`, flowed in by the identity-provider mapper and renamed to `department` along the way. You can also check `GET /admin/realms/keycloak-demo/users/{id}/federated-identity` to see the link back to `external-idp`'s `carol`.
