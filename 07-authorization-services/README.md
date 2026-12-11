# Chapter 07: Authorization services (UMA)

Demonstrates Keycloak's fine-grained authorization services: instead of
hardcoding "does this role let you call this endpoint" in application code,
the backend asks Keycloak whether a specific user is allowed a specific
action on a specific resource, and gets back a **Requesting Party Token
(RPT)** that proves it.

This builds on [Chapter 01](../01-realms-and-clients/README.md)'s realm roles
and users, and [Chapter 02](../02-auth-flows/README.md)'s Direct Grant flow
for getting a base user access token.

## Try it in the UI

The shared sample SPA (`app/spa/`) has a Chapter 07 panel: pick a user and a
permission, then click through the three steps below. See
[Setup](#setup) to start the SPA and backend, then open
`http://localhost:5173/#ch07`.

## What's been added

- `demo-service-client` (from Chapter 02) is now also a UMA **resource
  server** (`authorizationServicesEnabled: true`), with:
  - A resource named `documents`, matching the URIs `/documents` and
    `/documents/*`, exposing two scopes: `view` and `edit`.
  - Two role-based policies: `demo-user-policy` (anyone with the `demo-user`
    realm role) and `demo-admin-policy` (anyone with `demo-admin`).
  - Two scope-based permissions: `documents#view` requires
    `demo-user-policy`, `documents#edit` requires `demo-admin-policy`.
- `alice` has both `demo-admin` and `demo-user` — she can view **and** edit.
  `bob` only has `demo-user` — he can view but not edit.
- The shared backend (`app/backend/server.js`) exposes `GET /documents`
  (requires a `documents#view` permission) and `POST /documents` (requires
  `documents#edit`), both enforced by checking the RPT's `permissions` claim
  via Keycloak's introspection endpoint — the same pattern Chapter 02's
  `/internal/ping` uses for a plain access token.

## Setup

Bring up the stack from the repo root (see the [root README](../README.md#quickstart)):

```
podman-compose up -d
```

Start the sample backend:

```
cd app/backend && npm install && npm start   # listens on :4000
```

## 1. Get a base user access token

Authorization services build on top of a normal access token — get one the
same way Chapter 02's Direct Grant demo does:

```
ALICE_TOKEN=$(curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=password -d client_id=demo-basics-client \
  -d username=alice -d password=alice-password \
  | python3 -c "import sys, json; print(json.load(sys.stdin)['access_token'])")

BOB_TOKEN=$(curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=password -d client_id=demo-basics-client \
  -d username=bob -d password=bob-password \
  | python3 -c "import sys, json; print(json.load(sys.stdin)['access_token'])")
```

## 2. Request an RPT for each permission

An RPT is requested from the same token endpoint, using the UMA ticket grant
type, the resource server as the `audience`, and the resource/scope being
asked for as `permission`:

```
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -H "Authorization: Bearer $ALICE_TOKEN" \
  -d grant_type=urn:ietf:params:oauth:grant-type:uma-ticket \
  -d audience=demo-service-client \
  -d permission=documents#view
```

**Expected result, `alice` × `view`**: succeeds — an RPT comes back (a normal
access-token-shaped JSON response), because `alice` has `demo-user`.

**Expected result, `alice` × `edit`** (same command with
`permission=documents#edit`): also succeeds — `alice` has `demo-admin` too.

**Expected result, `bob` × `view`** (same command with `$BOB_TOKEN`): succeeds
— `bob` has `demo-user`.

**Expected result, `bob` × `edit`**: **fails** —

```json
{"error":"access_denied","error_description":"not_authorized"}
```

— `bob` doesn't have `demo-admin`, so `documents-edit-permission`'s policy
denies him, and no RPT is issued at all.

## 3. Call the backend with the RPT

```
RPT=$(curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -H "Authorization: Bearer $ALICE_TOKEN" \
  -d grant_type=urn:ietf:params:oauth:grant-type:uma-ticket \
  -d audience=demo-service-client -d permission=documents#view \
  | python3 -c "import sys, json; print(json.load(sys.stdin)['access_token'])")

curl -s http://localhost:4000/documents -H "Authorization: Bearer $RPT"
```

**Expected result**: `200 OK` with the demo document list — the backend
introspected the RPT, found a `documents#view` permission in it, and allowed
the request. The same call with an `edit`-scoped RPT against
`POST /documents` succeeds for `alice`; since `bob` can never obtain an
`edit`-scoped RPT in the first place, there's no RPT for him to call the
backend with at all — the denial happens at Keycloak, before the backend is
even involved.

## Cleanup

```
podman-compose down
```
