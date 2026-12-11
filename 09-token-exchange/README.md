# Chapter 09: Token exchange (V2)

Keycloak 26.8.2 ships two generations of OAuth2 Token Exchange (RFC 8693): **Standard Token
Exchange (V2)**, covered here, and the legacy **Token Exchange (V1)**, which also supports
impersonation and is covered in [Chapter 10](../10-impersonation/README.md).

Standard Token Exchange is same-realm, client-to-client only: a client that already holds a
user's token for one audience exchanges it for an equivalent token re-audienced to another
client — without the user authenticating again, and without the exchanging client ever seeing the
user's password.

## What's in the realm

- `demo-spa-client` and `demo-basics-client` (from [Chapter 01](../01-realms-and-clients/README.md)
  and [Chapter 02](../02-auth-flows/README.md)) each carry a `demo-service-client-audience`
  protocol mapper — every token they issue includes `demo-service-client` in its `aud` claim. This
  is a prerequisite for the exchange below, not incidental: Standard Token Exchange only lets a
  client exchange a subject token that **already lists that client in its audience**.
- `demo-service-client` (confidential, from Chapter 02) has its **Standard token exchange** switch
  turned on — the one piece of client config this feature needs, visible on the client's
  Settings page in the admin console ("Capability config" → "Standard Token Exchange"), and set in
  `realm-exports/keycloak-demo.json` as the client attribute `standard.token.exchange.enabled`.
  No startup `--features` flag is needed — Standard Token Exchange is enabled by default in
  Keycloak 26.8.2.

## Setup

```
podman-compose up -d
cd app/backend && npm install && npm start   # listens on :4000
```

**Try it in the UI**: serve the SPA (`node app/spa/serve.js`), open
`http://localhost:5173/#ch09`, and run all four wizard steps in order.

## 1. Get alice's token (demo-basics-client, for curl convenience)

The wizard panel uses a real `demo-spa-client` Authorization Code + PKCE login (see
[Chapter 02](../02-auth-flows/README.md)); for a pure curl walkthrough, a Direct Grant against
`demo-basics-client` produces an equivalent token — same audience mapper, so the exchange below
works identically either way.

```bash
SUBJECT_TOKEN=$(curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d client_id=demo-basics-client \
  -d grant_type=password \
  -d username=alice \
  -d password=alice-password \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

echo "$SUBJECT_TOKEN" | cut -d. -f2 | python3 -c "
import sys,base64,json
p = sys.stdin.read() + '=' * 3
print(json.dumps(json.loads(base64.urlsafe_b64decode(p)), indent=2))
"
```

**Expected result**: the decoded token shows `"azp": "demo-basics-client"` and
`"aud": "demo-service-client"` — alice's token, but already naming `demo-service-client` as an
audience.

## 2. Exchange it for a demo-service-client-audienced token

```bash
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=urn:ietf:params:oauth:grant-type:token-exchange \
  -d client_id=demo-service-client \
  -d client_secret=demo-service-client-secret \
  -d subject_token="$SUBJECT_TOKEN" \
  -d subject_token_type=urn:ietf:params:oauth:token-type:access_token \
  -d audience=demo-service-client
```

**Expected result**: a fresh access token comes back (`"issued_token_type":
"urn:ietf:params:oauth:token-type:access_token"`). Decode it and compare to the subject token:
`sub` is unchanged (still alice), but `azp` and `aud` now both read `demo-service-client` — the
token has been re-issued as if demo-service-client itself were the party presenting it, while
still carrying alice's identity and realm roles.

## 3. Confirm the exchanged token actually works

```bash
EXCHANGED_TOKEN=$(curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=urn:ietf:params:oauth:grant-type:token-exchange \
  -d client_id=demo-service-client \
  -d client_secret=demo-service-client-secret \
  -d subject_token="$SUBJECT_TOKEN" \
  -d subject_token_type=urn:ietf:params:oauth:token-type:access_token \
  -d audience=demo-service-client \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

curl -s http://localhost:4000/internal/ping -H "Authorization: Bearer $EXCHANGED_TOKEN"
```

**Expected result**: `{"message":"pong — token validated via introspection","client_id":"demo-service-client","azp":"demo-service-client",...}`
— the backend's introspection-protected endpoint accepts the exchanged token exactly as it would
accept demo-service-client's own Client Credentials token.

## What happens without the audience mapper (denial case)

If you try this exchange against a token whose `aud` doesn't already include
`demo-service-client` — e.g. a token from a client with no such mapper — Keycloak rejects the
exchange outright with `access_denied: "Client is not within the token audience"`. Standard Token
Exchange doesn't introduce a separate permission/policy object to configure; the audience claim
**is** the authorization check.

## Cleanup

```
podman-compose down
```
