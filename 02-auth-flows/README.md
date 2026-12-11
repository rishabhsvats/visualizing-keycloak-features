# Chapter 02: Standard auth flows

Demonstrates three OAuth2/OIDC grant types side by side, using the realm built
up in [Chapter 01](../01-realms-and-clients/README.md), and shows what each one
is for.

**Try it in the UI**: once the stack and sample app are running (see Setup
below), open http://localhost:5173/#ch02 for a step-by-step wizard walking
through all three grant types, with the raw request/response and decoded
tokens for each step. The curl walkthrough below shows the same requests at
the wire level.

| Grant type | Who uses it | Client | Demonstrated via |
|---|---|---|---|
| Authorization Code + PKCE | A user-facing app (browser SPA) | `demo-spa-client` (public) | the sample SPA |
| Direct Grant (Resource Owner Password Credentials) | A trusted first-party client exchanging a user's own credentials directly | `demo-basics-client` (public) | curl |
| Client Credentials | One backend service authenticating as itself, no end user involved | `demo-service-client` (confidential) | the sample backend |

## Setup

Bring up the stack from the repo root (see the [root README](../README.md#quickstart)):

```
podman-compose up -d
```

This realm now also contains `demo-spa-client` and `demo-service-client` in
addition to Chapter 01's objects.

Then start the sample backend and SPA in two terminals:

```
cd app/backend && npm install && npm start   # listens on :4000
cd app/spa && node serve.js                  # listens on :5173
```

## 1. Authorization Code + PKCE (the SPA)

Open http://localhost:5173, click **Log in**, and sign in as `alice` /
`alice-password`. You're redirected to Keycloak's login page, then back to the
SPA with an authorization code, which the page exchanges for tokens using PKCE
(`code_verifier`/`code_challenge`, no client secret — appropriate for a public
client that can't keep a secret).

**Expected result**: the page displays the decoded access token's claims,
including `preferred_username: "alice"` and her `realm_access.roles`. The
`azp` claim is `demo-spa-client`.

Use this when: a user is present and needs to authenticate interactively in a
browser-based app.

## 2. Direct Grant / ROPC (curl)

```
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d client_id=demo-basics-client \
  -d grant_type=password \
  -d username=alice \
  -d password=alice-password
```

**Expected result**: a token response comes back directly from a single
request — no redirect, no browser. Decoding the `access_token` shows the same
`realm_access.roles` as Chapter 01.

Use this when: the client is highly trusted with the user's raw credentials
(e.g. a first-party CLI) — generally avoid this grant for third-party or
browser-based clients, since it requires the client to see the user's password.

## 3. Client Credentials (service-to-service)

```
curl -s http://localhost:4000/service-call
```

Under the hood, the backend's `/service-call` endpoint:
1. Requests its own token from Keycloak as `demo-service-client`, using
   `grant_type=client_credentials` and its client secret — no user involved.
2. Calls its own `/internal/ping` endpoint with that token.
3. `/internal/ping` validates the token via Keycloak's introspection endpoint
   (`/protocol/openid-connect/token/introspect`) and returns a confirmation.

**Expected result**:

```json
{
  "service_call_result": {
    "message": "pong — token validated via introspection",
    "client_id": "demo-service-client",
    "azp": "demo-service-client",
    "token_type": "Bearer",
    "scope": "email profile"
  }
}
```

Use this when: two backend services need to authenticate to each other with no
user in the loop.

## Cleanup

```
podman-compose down
```
(and stop the backend/SPA processes)
