// Minimal backend for the Keycloak feature quick-start.
// Demonstrates the Client Credentials grant (service-to-service) for Chapter 02:
// GET /service-call fetches its own client-credentials token from Keycloak, then
// uses it to call GET /internal/ping on this same server, which validates the
// token via Keycloak's token introspection endpoint before answering.
// Chapter 07 adds GET/POST /documents, protected by a UMA-issued RPT.
// Chapter 05's UI panel adds GET /api/admin/users/:username, a thin proxy onto
// the Admin REST API (using the master-realm admin-cli credentials) so the
// browser can confirm a brokered user's attributes/federated-identity link
// without ever holding the realm admin's password itself.

const express = require('express');

const PORT = process.env.PORT || 4000;
const KEYCLOAK_BASE_URL = process.env.KEYCLOAK_BASE_URL || 'http://localhost:8080';
const REALM = process.env.KEYCLOAK_REALM || 'keycloak-demo';
const SERVICE_CLIENT_ID = process.env.SERVICE_CLIENT_ID || 'demo-service-client';
const SERVICE_CLIENT_SECRET = process.env.SERVICE_CLIENT_SECRET || 'demo-service-client-secret';
const ADMIN_USERNAME = process.env.KEYCLOAK_ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.KEYCLOAK_ADMIN_PASSWORD || 'admin';

const TOKEN_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/token`;
const INTROSPECT_ENDPOINT = `${TOKEN_ENDPOINT}/introspect`;
const MASTER_TOKEN_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/master/protocol/openid-connect/token`;
const ADMIN_API_BASE = `${KEYCLOAK_BASE_URL}/admin/realms/${REALM}`;

async function getAdminToken() {
  const res = await fetch(MASTER_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: ADMIN_USERNAME,
      password: ADMIN_PASSWORD,
    }),
  });
  if (!res.ok) {
    throw new Error(`failed to obtain admin token: ${res.status} ${await res.text()}`);
  }
  const { access_token: accessToken } = await res.json();
  return accessToken;
}

const app = express();

// The SPA's wizard panels call this backend directly from browser JS (for
// flows proxied here because they need a secret/private key) — allow that
// cross-origin call. This is a local demo stack with no untrusted origins,
// so a wildcard is fine; a real deployment would scope this down.
app.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  next();
});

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

// Chapter 02's UI wizard panel for Client Credentials: performs ONLY the
// client-credentials token request (no /internal/ping hop) so the panel can
// show the grant itself in isolation. The real request includes the client
// secret; it's redacted in the description returned here since this endpoint
// is reachable from browser JS.
app.get('/api/flows/client-credentials', async (_req, res) => {
  const simulatedTokenRequest = {
    method: 'POST',
    url: TOKEN_ENDPOINT,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=client_credentials&client_id=${SERVICE_CLIENT_ID}&client_secret=***redacted, known only to this backend***`,
  };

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
    const tokenBody = await tokenRes.json().catch(async () => ({ raw: await tokenRes.text() }));
    if (!tokenRes.ok) {
      return res.status(502).json({ simulated_token_request: simulatedTokenRequest, keycloak_status: tokenRes.status, error: tokenBody });
    }
    return res.status(200).json({
      simulated_token_request: simulatedTokenRequest,
      ...tokenBody,
    });
  } catch (err) {
    return res.status(500).json({ error: 'client-credentials request failed', detail: String(err) });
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

// Chapter 05's UI panel: look up a user via the Admin REST API, plus their
// federated-identity links, so the brokered-login panel can show that
// auto-provisioning actually happened (without the browser ever holding the
// realm admin's password).
app.get('/api/admin/users/:username', async (req, res) => {
  const simulatedAdminTokenRequest = {
    method: 'POST',
    url: MASTER_TOKEN_ENDPOINT,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=password&client_id=admin-cli&username=admin&password=***redacted, known only to this backend***',
  };

  try {
    const adminToken = await getAdminToken();
    const usersUrl = `${ADMIN_API_BASE}/users?username=${encodeURIComponent(req.params.username)}`;
    const usersRes = await fetch(usersUrl, { headers: { Authorization: `Bearer ${adminToken}` } });
    const users = await usersRes.json().catch(async () => ({ raw: await usersRes.text() }));
    if (!usersRes.ok) {
      return res.status(502).json({ simulated_admin_token_request: simulatedAdminTokenRequest, keycloak_status: usersRes.status, error: users });
    }
    if (!Array.isArray(users) || users.length === 0) {
      return res.status(404).json({ simulated_admin_token_request: simulatedAdminTokenRequest, error: `no user named ${req.params.username} found` });
    }
    const user = users[0];

    const federatedIdentityUrl = `${ADMIN_API_BASE}/users/${user.id}/federated-identity`;
    const federatedRes = await fetch(federatedIdentityUrl, { headers: { Authorization: `Bearer ${adminToken}` } });
    const federatedIdentity = await federatedRes.json().catch(async () => ({ raw: await federatedRes.text() }));

    return res.status(200).json({
      simulated_admin_token_request: simulatedAdminTokenRequest,
      user: { id: user.id, username: user.username, email: user.email, attributes: user.attributes, federationLink: user.federationLink },
      federatedIdentity,
    });
  } catch (err) {
    return res.status(500).json({ error: 'admin user lookup failed', detail: String(err) });
  }
});

// Chapter 06's UI panel: trigger a full sync of the demo-ldap user-storage
// provider, needing the realm admin's own credentials — looks up demo-ldap's
// component id, then POSTs the sync action, mirroring what the chapter's
// README does by hand via kcadm.sh/curl.
app.post('/api/ldap/sync', async (_req, res) => {
  const simulatedAdminTokenRequest = {
    method: 'POST',
    url: MASTER_TOKEN_ENDPOINT,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=password&client_id=admin-cli&username=admin&password=***redacted, known only to this backend***',
  };

  try {
    const adminToken = await getAdminToken();
    const componentsUrl = `${ADMIN_API_BASE}/components?name=demo-ldap`;
    const componentsRes = await fetch(componentsUrl, { headers: { Authorization: `Bearer ${adminToken}` } });
    const components = await componentsRes.json().catch(async () => ({ raw: await componentsRes.text() }));
    if (!componentsRes.ok || !Array.isArray(components) || components.length === 0) {
      return res.status(502).json({
        simulated_admin_token_request: simulatedAdminTokenRequest,
        error: 'could not find the demo-ldap user-storage component',
        detail: components,
      });
    }
    const componentId = components[0].id;

    const syncUrl = `${ADMIN_API_BASE}/user-storage/${componentId}/sync?action=triggerFullSync`;
    const syncRes = await fetch(syncUrl, { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` } });
    const syncResult = await syncRes.json().catch(async () => ({ raw: await syncRes.text() }));

    return res.status(syncRes.status).json({
      simulated_admin_token_request: simulatedAdminTokenRequest,
      component_id: componentId,
      sync_result: syncResult,
    });
  } catch (err) {
    return res.status(500).json({ error: 'LDAP sync failed', detail: String(err) });
  }
});

// Chapter 07: the "documents" resource, protected by a UMA-issued RPT rather
// than a hardcoded role check. Callers must present an RPT obtained from
// Keycloak's token endpoint (grant_type=urn:ietf:params:oauth:grant-type:uma-ticket,
// audience=demo-service-client, permission=documents#view|documents#edit) —
// see 07-authorization-services/README.md for how to request one. This
// endpoint just validates the RPT via introspection and checks it actually
// carries the permission for the requested method, the same way /internal/ping
// validates a plain access token.
async function requireDocumentsPermission(req, res, scope) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : null;
  if (!token) {
    res.status(401).json({ error: 'missing bearer RPT' });
    return null;
  }

  const introspectRes = await fetch(INTROSPECT_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${SERVICE_CLIENT_ID}:${SERVICE_CLIENT_SECRET}`).toString('base64')}`,
    },
    body: new URLSearchParams({ token, token_type_hint: 'requesting_party_token' }),
  });
  const introspection = await introspectRes.json();

  if (!introspection.active) {
    res.status(401).json({ error: 'RPT not active', introspection });
    return null;
  }

  const permissions = introspection.permissions || [];
  const hasPermission = permissions.some(
    (p) => p.rsname === 'documents' && Array.isArray(p.scopes) && p.scopes.includes(scope)
  );
  if (!hasPermission) {
    res.status(403).json({ error: `RPT does not grant documents#${scope}`, permissions });
    return null;
  }

  return introspection;
}

app.get('/documents', async (req, res) => {
  const introspection = await requireDocumentsPermission(req, res, 'view');
  if (!introspection) return;
  return res.json({
    message: 'documents#view granted',
    documents: ['quarterly-report.pdf', 'onboarding-guide.pdf'],
    permissions: introspection.permissions,
  });
});

app.post('/documents', async (req, res) => {
  const introspection = await requireDocumentsPermission(req, res, 'edit');
  if (!introspection) return;
  return res.json({
    message: 'documents#edit granted — document updated (demo only, nothing is actually persisted)',
    permissions: introspection.permissions,
  });
});

app.listen(PORT, () => {
  console.log(`Sample backend listening on http://localhost:${PORT}`);
});
