# Chapter 10: Impersonation (Token exchange V1)

Keycloak 26.8.2 ships two generations of OAuth2 Token Exchange (RFC 8693): the newer
**Standard Token Exchange (V2)**, covered in [Chapter 09](../09-token-exchange/README.md), and the
legacy **Token Exchange (V1)**, covered here. V1 is the one that supports impersonation: a client
obtaining a token for a specific user directly, without that user ever authenticating or a subject
token being presented at all.

This is the mechanism behind an internal support/admin tool that needs to "act as" an end user —
e.g. to reproduce a bug from their account — without ever learning their password.

## What's in the realm

- Keycloak is started with `--features=token-exchange,admin-fine-grained-authz:v1` (see
  `podman-compose.yml`). Token Exchange V1 is a disabled-by-default preview feature; Fine-Grained
  Admin Permissions V1 (FGAP) is what token-exchange V1 uses to decide who may impersonate whom
  (FGAP V2, the current default, dropped token-exchange permission support entirely).
- `demo-support-tool-client` (confidential, service-accounts enabled) stands in for the internal
  support tool.
- The realm's built-in `realm-management` client carries a `authorizationSettings` block granting
  `demo-support-tool-client` — and only that client — the `impersonate` fine-grained permission on
  the `Users` resource. This is the realm-export equivalent of: open the admin console, go to
  **Users → Permissions**, switch "Permissions enabled" on, open the generated "impersonate"
  permission, and attach a client policy naming `demo-support-tool-client` as the allowed actor.
  All of this round-trips cleanly through `--import-realm` — no post-import Admin REST step is
  needed, contrary to this chapter's original assumption (see the chapter's resolution comment on
  its tracking issue for how that was confirmed).
- **Enabling FGAP V1 surfaces a "Permissions" tab** on Users (and other resource types) in the
  admin console — a different, admin-facing authorization engine from [Chapter 07](../07-authorization-services/README.md)'s
  UMA authorization services, which protects application resources (like the `documents` endpoint),
  not Keycloak's own admin API.

## Setup

```
podman-compose up -d
cd app/backend && npm install && npm start   # listens on :4000
```

**Try it in the UI**: serve the SPA (`node app/spa/serve.js`), open
`http://localhost:5173/#ch10`, and run both wizard steps.

## 1. Impersonate bob as demo-support-tool-client

```bash
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=urn:ietf:params:oauth:grant-type:token-exchange \
  -d client_id=demo-support-tool-client \
  -d client_secret=demo-support-tool-client-secret \
  -d requested_subject=bob \
  -d scope=openid
```

**Expected result**: a token set comes back, including an `id_token`. Decode it:

```bash
# paste the id_token value from the response above
echo "$ID_TOKEN" | cut -d. -f2 | python3 -c "
import sys,base64,json
p = sys.stdin.read() + '=' * 3
print(json.dumps(json.loads(base64.urlsafe_b64decode(p)), indent=2))
"
```

`sub` is bob's actual user id, and `azp` is `demo-support-tool-client` — the token identifies bob,
issued to the support tool acting on his behalf. The **access token** itself, notably, carries no
`sub` claim at all (only `azp` and `realm_access`) — call `/userinfo` with it if you need to
resolve the identity from the access token alone:

```bash
curl -s http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/userinfo \
  -H "Authorization: Bearer $ACCESS_TOKEN"
# {"sub":"<bob's user id>"}
```

## 2. Confirm demo-service-client cannot do the same

```bash
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=urn:ietf:params:oauth:grant-type:token-exchange \
  -d client_id=demo-service-client \
  -d client_secret=demo-service-client-secret \
  -d requested_subject=bob \
  -d scope=openid
```

**Expected result**: `{"error":"access_denied","error_description":"Client not allowed to exchange"}`
— holding a valid client secret is not enough; only a client explicitly granted the `impersonate`
permission can use this grant.

## Cleanup

```
podman-compose down
```
