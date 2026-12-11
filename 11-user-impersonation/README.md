# Chapter 11: User impersonation (Token exchange V1)

[Chapter 10](../10-impersonation/README.md) covered a client "naked" impersonating a user directly —
no subject token, no prior login. Keycloak's legacy **Token Exchange (V1)** also supports the other
shape RFC 8693 was actually designed around: a logged-in user exchanges their own access token for
one acting as a *different* user, via the same `requested_subject` parameter, but this time with a
`subject_token` present.

This is the mechanism behind an admin/support user who wants to "act as" another user from inside
their own session — e.g. alice, a support lead, reproducing a bug from bob's account — as opposed to
a backend tool impersonating users on its own authority.

## What's in the realm

- Reuses the same `--features=token-exchange,admin-fine-grained-authz:v1` Keycloak already starts
  with (see [Chapter 10](../10-impersonation/README.md)) — no new feature flags needed.
- Reuses the same `impersonate` fine-grained permission on the `Users` resource of the built-in
  `realm-management` client. A new **role-based** policy, `demo-admin-role-may-impersonate`, is
  added alongside Chapter 10's client-based policy, and the permission's `decisionStrategy` is
  widened from `UNANIMOUS` to `AFFIRMATIVE` — so either policy alone is enough to grant access. This
  means alice (who holds `demo-admin`) can impersonate, independently of Chapter 10's
  `demo-support-tool-client` grant. All of this round-trips through `--import-realm` the same way
  Chapter 10's permission setup did — no post-import Admin REST step needed.
- `demo-service-client` (confidential, already set up for exchanges in [Chapter 09](../09-token-exchange/README.md))
  performs the actual exchange, using its own secret plus the acting user's access token as
  `subject_token`.
- **Important behavioral difference from Chapter 10's naked impersonation, confirmed empirically**:
  Keycloak checks the `impersonate` permission against *the user the `subject_token` represents*,
  not the exchanging client — so alice succeeds and bob (lacking `demo-admin`) is denied, even though
  both requests go through the same `demo-service-client`. Also, a subject-token-based exchange's
  granted **scope is bounded by the subject token's own scope** — unlike Chapter 10's naked exchange.
  Request `scope=openid` when fetching the acting user's own token, or the subsequent exchange
  silently narrows to scope `""` and omits the `id_token` (you get a `token_type=Bearer`
  access/refresh token pair but a 403 `insufficient_scope` from `/userinfo`).
- V1's `impersonate` permission has no per-target-user granularity: once alice is granted the
  permission, she can target `requested_subject` for *any* realm user, not just bob specifically.

## Setup

```
podman-compose up -d
cd app/backend && npm install && npm start   # listens on :4000
```

**Try it in the UI**: serve the SPA (`node app/spa/serve.js`), open
`http://localhost:5173/#ch11`, and run all five wizard steps — Step 1 redirects you to log in as
alice.

## 1. Log in as alice and get her own access token

```bash
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=password \
  -d client_id=demo-basics-client \
  -d username=alice \
  -d password=alice-password \
  -d scope=openid
```

(The wizard does this via Authorization Code + PKCE against `demo-spa-client` instead — this curl
walkthrough uses Direct Grant/ROPC against `demo-basics-client` for brevity, since the subject
token's origin doesn't matter to the exchange itself. Note the explicit `scope=openid` — see above.)

**Expected result**: a token set including an `access_token` with `"scope":"openid ..."`. Save
`access_token` as `$ALICE_TOKEN`.

## 2. Exchange alice's token for one acting as bob

```bash
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=urn:ietf:params:oauth:grant-type:token-exchange \
  -d client_id=demo-service-client \
  -d client_secret=demo-service-client-secret \
  -d subject_token=$ALICE_TOKEN \
  -d subject_token_type=urn:ietf:params:oauth:token-type:access_token \
  -d requested_subject=bob \
  -d scope=openid
```

**Expected result**: a token set with `"scope":"openid"` and an `id_token`. Decode it:

```bash
echo "$ID_TOKEN" | cut -d. -f2 | python3 -c "
import sys,base64,json
p = sys.stdin.read() + '=' * 3
print(json.dumps(json.loads(base64.urlsafe_b64decode(p)), indent=2))
"
```

`sub` is bob's actual user id, `azp` is `demo-service-client`, and an `act` claim identifies the
actor: `{"sub": "<alice's user id>", "preferred_username": "alice"}` — the token genuinely
identifies bob, acting on alice's behalf. As in Chapter 10, the **access token** itself carries no
`sub` claim; confirm the identity via `/userinfo`:

```bash
curl -s http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/userinfo \
  -H "Authorization: Bearer $ACCESS_TOKEN"
# {"sub":"<bob's user id>"}
```

## 3. Confirm bob cannot do the same

```bash
BOB_TOKEN=$(curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=password -d client_id=demo-basics-client \
  -d username=bob -d password=bob-password -d scope=openid \
  | python3 -c "import sys,json;print(json.load(sys.stdin)['access_token'])")

curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=urn:ietf:params:oauth:grant-type:token-exchange \
  -d client_id=demo-service-client \
  -d client_secret=demo-service-client-secret \
  -d subject_token=$BOB_TOKEN \
  -d subject_token_type=urn:ietf:params:oauth:token-type:access_token \
  -d requested_subject=alice \
  -d scope=openid
```

**Expected result**: `{"error":"access_denied","error_description":"Client not allowed to exchange"}`
— the identical request shape through the identical client, but bob lacks the `demo-admin` role, so
neither of the `impersonate` permission's policies grants him.

## Cleanup

```
podman-compose down
```
