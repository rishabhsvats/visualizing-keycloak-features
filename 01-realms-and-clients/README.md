# Chapter 01: Realms, clients, users, roles — the basics

Demonstrates Keycloak's core building blocks: a realm, a client, realm roles, a group, and users — and shows how role/group membership shows up in an issued token.

## Setup

Bring up the stack from the repo root (see the [root README](../README.md#quickstart) for the full Quickstart):

```
podman-compose up -d
```

This imports the `keycloak-demo` realm, which already contains everything this chapter walks through.

## What's in the realm

- **Realm roles**: `demo-admin`, `demo-user`.
- **Group**: `demo-group`, which maps the `demo-user` realm role onto its members.
- **Client**: `demo-basics-client` — a public client with direct-access-grants enabled, used here only to request tokens for inspection (not to demonstrate a particular grant type — that's Chapter 02's job).
- **Users**:
  - `alice` / `alice-password` — assigned both `demo-admin` and `demo-user` realm roles directly.
  - `bob` / `bob-password` — a member of `demo-group` (and so inherits `demo-user` via the group), with no direct role assignment.

## 1. Look at the objects in the admin console

1. Open http://localhost:8080/admin and log in with `admin` / `admin`.
2. Switch the realm selector (top left) to `keycloak-demo`.
3. **Realm roles**: go to *Realm roles* — see `demo-admin` and `demo-user`.
4. **Groups**: go to *Groups* → `demo-group` → *Role mapping* tab — see `demo-user` mapped onto the group.
5. **Clients**: go to *Clients* → `demo-basics-client` — note it's a public client with *Standard flow* off and *Direct access grants* on.
6. **Users**: go to *Users* → `alice` → *Role mapping* tab — see `demo-admin` and `demo-user` assigned directly. Go to `bob` → *Groups* tab — see membership in `demo-group`, and note `bob` has no direct role mapping (it comes from the group instead).

## 2. Confirm role/group membership shows up in a token

Request a token for each user directly from the token endpoint (Direct Grant is used here purely to fetch a token to inspect — Chapter 02 covers grant types as the feature in their own right):

```
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d client_id=demo-basics-client \
  -d grant_type=password \
  -d username=alice \
  -d password=alice-password \
  | python3 -c "import sys, json; print(json.load(sys.stdin)['access_token'])" \
  | cut -d. -f2 | base64 -d 2>/dev/null | python3 -m json.tool
```

**Expected result**: the decoded access token's `realm_access.roles` includes both `demo-admin` and `demo-user`.

Repeat for `bob` (`-d username=bob -d password=bob-password`):

**Expected result**: `bob`'s token also carries `demo-user` in `realm_access.roles` — inherited from `demo-group` membership rather than a direct role assignment — demonstrating that group-based role mapping and direct role mapping both flow into the token the same way.

## Cleanup

```
podman-compose down
```
