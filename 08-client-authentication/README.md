# Chapter 08: Client authentication methods

Every chapter so far that used a confidential client ([Chapter 02](../02-auth-flows/README.md)'s
`demo-service-client`, [Chapter 07](../07-authorization-services/README.md)'s UMA resource
server) authenticated it the simplest way: `client_id` + `client_secret` sent directly in the
token request body. Keycloak supports two other ways a confidential client can prove its
identity, both of which avoid ever putting the secret itself on the wire.

## The three methods

- **Client ID + Secret** (`client-secret`, Keycloak's default) — already demonstrated by
  `demo-service-client` since Chapter 02. Simple, but the secret is transmitted on every request.
- **`client_secret_jwt`** — the client signs a short-lived JWT ("client assertion") using its own
  secret as an HMAC key, and sends the *signature*, not the secret. Keycloak verifies the
  signature using the same secret it already has on file.
- **`private_key_jwt`** — the client signs the assertion with an RSA private key it alone holds;
  Keycloak verifies it against a public key (or JWKS) registered on the client. The private key
  never leaves the client at all, not even to sign a request — it's used locally to produce a
  signature, and only the signature travels.

Both JWT-based methods also mean an attacker who captures one request can't replay the same
credential indefinitely — each assertion is a fresh, short-lived (60-second, in this demo), single
-use JWT with its own `jti`, `iat`, and `exp`, rather than a long-lived secret that's the same on
every call.

**X.509 / mutual TLS client authentication** (`client-x509`) is the remaining built-in method —
intentionally **out of scope** for this quick-start (see the map,
[round 2](https://github.com/rishabhsvats/visualizing-keycloak-features/issues/12)'s "Out of
scope" section): it requires standing up real TLS termination with client-certificate
verification in front of Keycloak, a meaningfully heavier infrastructure lift than this project
takes on anywhere else.

## What's been added

- `demo-jwt-secret-client` — confidential, `clientAuthenticatorType: client-secret-jwt`,
  `serviceAccountsEnabled`. Its secret (`demo-jwt-secret-client-hmac-signing-secret`, visible in
  `realm-exports/keycloak-demo.json` since this is a local throwaway demo) is the HMAC signing key.
- `demo-jwt-key-client` — confidential, `clientAuthenticatorType: client-jwt`,
  `serviceAccountsEnabled`. Its public key is registered directly on the client config
  (`jwt.credential.public.key`, `use.jwks.url: false`) — confirmed live against this project's
  Keycloak 26.8.2 instance that a static public key works with no JWKS endpoint required. The
  matching private key lives at `app/backend/keys/demo-jwt-key-client-private.pem`, generated once
  and committed as clearly-labeled throwaway demo material (see that directory's README) — never
  reuse this key or this committed-private-key pattern for anything beyond this local demo.
- Backend endpoints `GET /api/flows/jwt-secret-auth` and `GET /api/flows/jwt-key-auth`: each
  builds and signs a client assertion JWT server-side (Node's built-in `crypto` module — no JWT
  library needed) and trades it for a token via the Client Credentials grant. The signing
  secret/key never reaches the browser.

## Setup

```
podman-compose up -d
cd app/backend && npm install && npm start   # listens on :4000
```

## Try it in the UI

Serve the SPA (`node app/spa/serve.js`, open `http://localhost:5173#ch08`) and run both panels —
each makes one backend-proxied call and shows the resulting token (decoded) and the client
assertion's own claims.

## 1. client_secret_jwt, from the command line

Build and sign a client assertion with the client's secret as the HMAC key, then trade it for a
token. A short Python snippet is the simplest way to do the HS256 signing by hand:

```bash
python3 -c "
import base64, json, time, hmac, hashlib

def b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()

client_id = 'demo-jwt-secret-client'
secret = 'demo-jwt-secret-client-hmac-signing-secret'
token_endpoint = 'http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token'
now = int(time.time())

header = {'alg': 'HS256', 'typ': 'JWT'}
payload = {'iss': client_id, 'sub': client_id, 'aud': token_endpoint, 'jti': f'cli-{now}', 'iat': now, 'exp': now + 60}
signing_input = b64url(json.dumps(header).encode()) + '.' + b64url(json.dumps(payload).encode())
sig = hmac.new(secret.encode(), signing_input.encode(), hashlib.sha256).digest()
print(signing_input + '.' + b64url(sig))
" > /tmp/assertion.jwt

curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=client_credentials \
  -d client_assertion_type=urn:ietf:params:oauth:client-assertion-type:jwt-bearer \
  -d client_assertion=$(cat /tmp/assertion.jwt)
```

**Expected result**: a normal Client Credentials access token comes back, with `azp` set to
`demo-jwt-secret-client` — Keycloak accepted the HMAC-signed assertion without ever seeing the
secret itself in this request.

## 2. private_key_jwt, from the command line

Same shape, but RSA-signed with the committed demo private key:

```bash
python3 -c "
import base64, json, time, subprocess

def b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()

client_id = 'demo-jwt-key-client'
token_endpoint = 'http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token'
now = int(time.time())

header = {'alg': 'RS256', 'typ': 'JWT'}
payload = {'iss': client_id, 'sub': client_id, 'aud': token_endpoint, 'jti': f'cli-{now}', 'iat': now, 'exp': now + 60}
signing_input = b64url(json.dumps(header).encode()) + '.' + b64url(json.dumps(payload).encode())
sig = subprocess.run(
    ['openssl', 'dgst', '-sha256', '-sign', 'app/backend/keys/demo-jwt-key-client-private.pem'],
    input=signing_input.encode(), capture_output=True,
).stdout
print(signing_input + '.' + b64url(sig))
" > /tmp/assertion.jwt

curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d grant_type=client_credentials \
  -d client_assertion_type=urn:ietf:params:oauth:client-assertion-type:jwt-bearer \
  -d client_assertion=$(cat /tmp/assertion.jwt)
```

**Expected result**: a normal Client Credentials access token, `azp` set to `demo-jwt-key-client`
— Keycloak verified the RSA signature against the public key registered on the client, without
ever being sent the private key.

## Cleanup

```
podman-compose down
```
