# Sample backend

Minimal Express backend used across chapters. From Chapter 02 it demonstrates the
Client Credentials grant (service-to-service): `GET /service-call` fetches its own
token from Keycloak as `demo-service-client`, then calls its own `GET /internal/ping`
with that token, which validates it via Keycloak's token introspection endpoint.

From Chapter 07 it will also serve the `/documents` resource protected by UMA
authorization.

## Run

```
cd app/backend
npm install
npm start
```

Listens on `http://localhost:4000` by default (override with `PORT`). Expects
Keycloak to be reachable at `http://localhost:8080` (override with
`KEYCLOAK_BASE_URL`).
