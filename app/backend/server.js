// Minimal backend for the Keycloak feature quick-start.
// Demonstrates the Client Credentials grant (service-to-service) for Chapter 02:
// GET /service-call fetches its own client-credentials token from Keycloak, then
// uses it to call GET /internal/ping on this same server, which validates the
// token via Keycloak's token introspection endpoint before answering.

const express = require('express');

const PORT = process.env.PORT || 4000;
const KEYCLOAK_BASE_URL = process.env.KEYCLOAK_BASE_URL || 'http://localhost:8080';
const REALM = process.env.KEYCLOAK_REALM || 'keycloak-demo';
const SERVICE_CLIENT_ID = process.env.SERVICE_CLIENT_ID || 'demo-service-client';
const SERVICE_CLIENT_SECRET = process.env.SERVICE_CLIENT_SECRET || 'demo-service-client-secret';

const TOKEN_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/token`;
const INTROSPECT_ENDPOINT = `${TOKEN_ENDPOINT}/introspect`;

const app = express();

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// Fetches a Client Credentials token for demo-service-client, then calls the
// locally protected /internal/ping endpoint with it — demonstrating
// service-to-service auth rather than validating an inbound user token.
app.get('/service-call', async (_req, res) => {
  try {
    const tokenRes = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: SERVICE_CLIENT_ID,
        client_secret: SERVICE_CLIENT_SECRET,
      }),
    });
    if (!tokenRes.ok) {
      return res.status(502).json({ error: 'failed to obtain client-credentials token', detail: await tokenRes.text() });
    }
    const { access_token: accessToken } = await tokenRes.json();

    const pingRes = await fetch(`http://localhost:${PORT}/internal/ping`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const pingBody = await pingRes.json();
    return res.status(pingRes.status).json({ service_call_result: pingBody });
  } catch (err) {
    return res.status(500).json({ error: 'service-call failed', detail: String(err) });
  }
});

// A "protected" endpoint: validates the bearer token via Keycloak's
// introspection endpoint (RFC 7662) rather than decoding it unchecked.
app.get('/internal/ping', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : null;
  if (!token) {
    return res.status(401).json({ error: 'missing bearer token' });
  }

  const introspectRes = await fetch(INTROSPECT_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${SERVICE_CLIENT_ID}:${SERVICE_CLIENT_SECRET}`).toString('base64')}`,
    },
    body: new URLSearchParams({ token }),
  });
  const introspection = await introspectRes.json();

  if (!introspection.active) {
    return res.status(401).json({ error: 'token not active', introspection });
  }

  return res.json({
    message: 'pong — token validated via introspection',
    client_id: introspection.client_id,
    azp: introspection.azp,
    token_type: introspection.token_type,
    scope: introspection.scope,
  });
});

app.listen(PORT, () => {
  console.log(`Sample backend listening on http://localhost:${PORT}`);
});
