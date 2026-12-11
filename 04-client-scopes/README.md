# Chapter 04: client scopes

Demonstrates how a client scope changes what ends up in an issued token, and the difference between a scope a client always gets (**default**) and one a client may ask for at login time (**optional**).

## Setup

Bring up the stack from the repo root (see the [root README](../README.md#quickstart)):

```
podman-compose up -d
```

This imports the `keycloak-demo` realm, which already contains everything this chapter walks through.

**Try it in the UI**: start the backend (`cd app/backend && npm install && npm start`) and the SPA (`node app/spa/serve.js`), then open `http://localhost:5173/#ch04` to click through the same before/after comparison this README walks through with curl below.

## What's in the realm

- **Client scope**: `demo-department` — a custom OIDC client scope with one protocol mapper that copies a user's `department` attribute into the token as a `department` claim.
- Assigned as an **optional** scope on `demo-basics-client` (from [Chapter 01](../01-realms-and-clients/README.md)) — the client can request it, but doesn't get it by default.
- **User attribute**: `alice` has `department: Platform Engineering` set (see [Chapter 01](../01-realms-and-clients/README.md) for her other details — roles, group membership, credentials).

Client scopes work the same way regardless of which grant type is used to get the token ([Chapter 02](../02-auth-flows/README.md) covers the grant types themselves) — this chapter uses `demo-basics-client`'s Direct Grant support via curl, since it's the simplest way to control the requested `scope` parameter without a browser.

## 1. Log in without requesting the scope

```bash
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d "client_id=demo-basics-client" \
  -d "grant_type=password" \
  -d "username=alice" \
  -d "password=alice-password" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])" \
  | cut -d. -f2 | python3 -c "
import sys,base64,json
p = sys.stdin.read() + '=' * 3
print(json.dumps(json.loads(base64.urlsafe_b64decode(p)), indent=2))
"
```

**Expected result**: no `department` claim in the decoded token. `demo-department` is optional, so a client that doesn't ask for it doesn't get it.

## 2. Log in requesting the scope

Same request, but add `demo-department` to the `scope` parameter alongside `openid`:

```bash
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d "client_id=demo-basics-client" \
  -d "grant_type=password" \
  -d "username=alice" \
  -d "password=alice-password" \
  -d "scope=openid demo-department" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])" \
  | cut -d. -f2 | python3 -c "
import sys,base64,json
p = sys.stdin.read() + '=' * 3
print(json.dumps(json.loads(base64.urlsafe_b64decode(p)), indent=2))
"
```

**Expected result**: the decoded token now includes `"scope": "openid demo-department"` and `"department": "Platform Engineering"`.

## Takeaway

A client scope bundles one or more protocol mappers (and optionally role mappings) under a name. Marking it **default** on a client means every token for that client includes it automatically; marking it **optional** means the client — or whoever's driving the login — chooses whether to ask for it via the `scope` parameter. This is how Keycloak lets the same client request different shaped tokens for different purposes, without needing a separate client per combination.
