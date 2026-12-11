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
// Chapter 08 adds GET /api/flows/jwt-secret-auth and GET /api/flows/jwt-key-auth,
// demonstrating client_secret_jwt and private_key_jwt client authentication —
// each signs a client assertion JWT server-side (the signing key/secret never
// reaches the browser) and trades it for a token via Client Credentials.
// Chapter 09 adds POST /api/flows/token-exchange, demonstrating Standard Token
// Exchange (V2): demo-service-client — the only client with its "Standard
// token exchange" switch enabled — exchanges a user's demo-spa-client-issued
// access token for one audienced to itself, using its own secret.
// Chapter 10 adds POST /api/flows/impersonate, demonstrating the legacy Token
// Exchange V1 impersonation grant: demo-support-tool-client — the only client
// granted the realm's "impersonate" fine-grained admin permission — exchanges
// nothing but its own secret for a token identifying bob directly
// (requested_subject, no subject_token). Passing { "authorized": false } runs
// the same request as demo-service-client instead, which holds no such
// permission, to demonstrate the denial.
// Chapter 11 adds POST /api/flows/impersonate-user, demonstrating user-to-user
// impersonation via the same legacy grant but WITH a subject_token: alice (who
// holds demo-admin) exchanges her own access token for one acting as bob,
// using demo-service-client's secret; bob attempting the identical exchange is
// denied since he lacks demo-admin.

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 4000;
const KEYCLOAK_BASE_URL = process.env.KEYCLOAK_BASE_URL || 'http://localhost:8080';
const REALM = process.env.KEYCLOAK_REALM || 'keycloak-demo';
const SERVICE_CLIENT_ID = process.env.SERVICE_CLIENT_ID || 'demo-service-client';
const SERVICE_CLIENT_SECRET = process.env.SERVICE_CLIENT_SECRET || 'demo-service-client-secret';
const ADMIN_USERNAME = process.env.KEYCLOAK_ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.KEYCLOAK_ADMIN_PASSWORD || 'admin';
const SUPPORT_TOOL_CLIENT_ID = process.env.SUPPORT_TOOL_CLIENT_ID || 'demo-support-tool-client';
const SUPPORT_TOOL_CLIENT_SECRET = process.env.SUPPORT_TOOL_CLIENT_SECRET || 'demo-support-tool-client-secret';
const JWT_SECRET_CLIENT_ID = process.env.JWT_SECRET_CLIENT_ID || 'demo-jwt-secret-client';
const JWT_SECRET_CLIENT_SECRET = process.env.JWT_SECRET_CLIENT_SECRET || 'demo-jwt-secret-client-hmac-signing-secret';
const JWT_KEY_CLIENT_ID = process.env.JWT_KEY_CLIENT_ID || 'demo-jwt-key-client';
const JWT_KEY_CLIENT_PRIVATE_KEY = fs.readFileSync(
  path.join(__dirname, 'keys', 'demo-jwt-key-client-private.pem'),
  'utf8'
);

const TOKEN_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/token`;
const INTROSPECT_ENDPOINT = `${TOKEN_ENDPOINT}/introspect`;
const USERINFO_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/userinfo`;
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
app.use(express.json());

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

// Chapter 08: build and sign a client-assertion JWT (RFC 7523), the credential
// a confidential client presents instead of (or alongside) a plain secret.
// Both `alg`s below are ones Keycloak accepts out of the box for the matching
// clientAuthenticatorType: HS256 for client-secret-jwt (the secret IS the HMAC
// key), RS256 for private_key_jwt (signed with the client's own private key,
// verified against the public key registered on the Keycloak client).
function base64url(buffer) {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function buildClientAssertion(clientId, alg, sign) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg, typ: 'JWT' };
  const payload = {
    iss: clientId,
    sub: clientId,
    aud: TOKEN_ENDPOINT,
    jti: `${clientId}-${now}-${Math.random().toString(36).slice(2)}`,
    iat: now,
    exp: now + 60,
  };
  const signingInput = `${base64url(Buffer.from(JSON.stringify(header)))}.${base64url(Buffer.from(JSON.stringify(payload)))}`;
  const signature = sign(signingInput);
  return { assertion: `${signingInput}.${base64url(signature)}`, payload };
}

async function clientCredentialsViaAssertion(clientId, alg, sign) {
  const { assertion, payload } = buildClientAssertion(clientId, alg, sign);
  // The assertion JWT itself is safe to show in full — it's a signed token
  // (header.payload.signature), not a secret. Only the signing key/secret
  // that produced it stays server-side and never appears here.
  const simulatedTokenRequest = {
    method: 'POST',
    url: TOKEN_ENDPOINT,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=client_credentials&client_assertion_type=urn:ietf:params:oauth:client-assertion-type:jwt-bearer&client_assertion=${assertion}`,
  };
  const params = new URLSearchParams({
    grant_type: 'client_credentials',
    client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
    client_assertion: assertion,
  });
  const tokenRes = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
  });
  const tokenBody = await tokenRes.json().catch(async () => ({ raw: await tokenRes.text() }));
  return {
    status: tokenRes.status,
    responseBody: {
      simulated_token_request: simulatedTokenRequest,
      client_assertion_claims: payload,
      ...tokenBody,
    },
  };
}

// client_secret_jwt: the client's own secret is used as an HMAC key to sign
// the assertion — the secret itself is never sent over the wire, only a
// signature produced with it.
app.get('/api/flows/jwt-secret-auth', async (_req, res) => {
  try {
    const result = await clientCredentialsViaAssertion(JWT_SECRET_CLIENT_ID, 'HS256', (signingInput) =>
      crypto.createHmac('sha256', JWT_SECRET_CLIENT_SECRET).update(signingInput).digest()
    );
    return res.status(result.status).json(result.responseBody);
  } catch (err) {
    return res.status(500).json({ error: 'client_secret_jwt request failed', detail: String(err) });
  }
});

// private_key_jwt: the assertion is signed with an RSA private key that never
// leaves this backend; Keycloak verifies it against the public key registered
// statically on demo-jwt-key-client (no JWKS endpoint needed for this demo).
app.get('/api/flows/jwt-key-auth', async (_req, res) => {
  try {
    const result = await clientCredentialsViaAssertion(JWT_KEY_CLIENT_ID, 'RS256', (signingInput) =>
      crypto.sign('RSA-SHA256', Buffer.from(signingInput), JWT_KEY_CLIENT_PRIVATE_KEY)
    );
    return res.status(result.status).json(result.responseBody);
  } catch (err) {
    return res.status(500).json({ error: 'private_key_jwt request failed', detail: String(err) });
  }
});

// Chapter 09: Standard Token Exchange (V2). demo-service-client (confidential,
// "Standard token exchange" enabled) exchanges a subject token for one
// audienced to itself — the exchanging client must already be present in the
// subject token's own `aud` claim, which is why demo-spa-client (and
// demo-basics-client, for the curl walkthrough) carry an audience mapper
// including demo-service-client. The browser sends its own (public-client)
// access token here; this backend performs the actual exchange, since it
// needs demo-service-client's secret.
app.post('/api/flows/token-exchange', async (req, res) => {
  const subjectToken = req.body && req.body.subject_token;
  if (!subjectToken) {
    return res.status(400).json({ error: 'missing subject_token in request body' });
  }

  const simulatedTokenRequest = {
    method: 'POST',
    url: TOKEN_ENDPOINT,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body:
      `grant_type=urn:ietf:params:oauth:grant-type:token-exchange` +
      `&client_id=${SERVICE_CLIENT_ID}&client_secret=***redacted, known only to this backend***` +
      `&subject_token=${subjectToken}` +
      `&subject_token_type=urn:ietf:params:oauth:token-type:access_token` +
      `&audience=${SERVICE_CLIENT_ID}`,
  };

  try {
    const tokenRes = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
        client_id: SERVICE_CLIENT_ID,
        client_secret: SERVICE_CLIENT_SECRET,
        subject_token: subjectToken,
        subject_token_type: 'urn:ietf:params:oauth:token-type:access_token',
        audience: SERVICE_CLIENT_ID,
      }),
    });
    const tokenBody = await tokenRes.json().catch(async () => ({ raw: await tokenRes.text() }));
    return res.status(tokenRes.status).json({
      simulated_token_request: simulatedTokenRequest,
      ...tokenBody,
    });
  } catch (err) {
    return res.status(500).json({ error: 'token exchange failed', detail: String(err) });
  }
});

// Chapter 10: legacy Token Exchange V1, used for impersonation. Unlike
// Chapter 09's exchange, there's no subject_token — the exchanging client
// authenticates with its own secret and names the user it wants to become via
// requested_subject. Only demo-support-tool-client has been granted the
// realm's FGAP "impersonate" permission on Users (see
// realm-exports/keycloak-demo.json's realm-management client); passing
// { "authorized": false } repeats the exact same request as demo-service-client
// instead, which holds no such permission, to show the denial.
app.post('/api/flows/impersonate', async (req, res) => {
  const authorized = !(req.body && req.body.authorized === false);
  const clientId = authorized ? SUPPORT_TOOL_CLIENT_ID : SERVICE_CLIENT_ID;
  const clientSecret = authorized ? SUPPORT_TOOL_CLIENT_SECRET : SERVICE_CLIENT_SECRET;

  const simulatedTokenRequest = {
    method: 'POST',
    url: TOKEN_ENDPOINT,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body:
      `grant_type=urn:ietf:params:oauth:grant-type:token-exchange` +
      `&client_id=${clientId}&client_secret=***redacted, known only to this backend***` +
      `&requested_subject=bob&scope=openid`,
  };

  try {
    const tokenRes = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
        client_id: clientId,
        client_secret: clientSecret,
        requested_subject: 'bob',
        scope: 'openid',
      }),
    });
    const tokenBody = await tokenRes.json().catch(async () => ({ raw: await tokenRes.text() }));
    if (!tokenRes.ok) {
      return res.status(tokenRes.status).json({ simulated_token_request: simulatedTokenRequest, acting_client: clientId, ...tokenBody });
    }

    // demo-support-tool-client has no registered web origins (it's a backend
    // client, not browser-facing), so the SPA can't call /userinfo with this
    // token itself — fetch it here instead, proving the exchanged token
    // really does identify bob, not just the client reading its own claims.
    const userinfoRes = await fetch(USERINFO_ENDPOINT, { headers: { Authorization: `Bearer ${tokenBody.access_token}` } });
    const userinfo = await userinfoRes.json().catch(async () => ({ raw: await userinfoRes.text() }));

    return res.status(200).json({
      simulated_token_request: simulatedTokenRequest,
      acting_client: clientId,
      userinfo,
      ...tokenBody,
    });
  } catch (err) {
    return res.status(500).json({ error: 'impersonation exchange failed', detail: String(err) });
  }
});

// Chapter 11: user-to-user impersonation via the same legacy Token Exchange V1
// grant, but with a subject_token present this time. The realm's "impersonate"
// FGAP permission (realm-exports/keycloak-demo.json's realm-management client)
// now also grants any demo-admin-role holder the right to impersonate, via a
// role-based policy alongside Chapter 10's client-based one. The exchanging
// client is demo-service-client (already set up for exchanges in Chapter 09) —
// it presents its own secret plus the acting user's own access token as
// subject_token, and requested_subject names who to become. Keycloak checks
// the permission against the user the subject_token represents, not the
// exchanging client, so alice (demo-admin) succeeds and bob (no demo-admin)
// is denied with the identical request shape.
app.post('/api/flows/impersonate-user', async (req, res) => {
  const subjectToken = req.body && req.body.subject_token;
  const requestedSubject = (req.body && req.body.requested_subject) || 'bob';
  if (!subjectToken) {
    return res.status(400).json({ error: 'missing subject_token in request body' });
  }

  const simulatedTokenRequest = {
    method: 'POST',
    url: TOKEN_ENDPOINT,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body:
      `grant_type=urn:ietf:params:oauth:grant-type:token-exchange` +
      `&client_id=${SERVICE_CLIENT_ID}&client_secret=***redacted, known only to this backend***` +
      `&subject_token=${subjectToken}` +
      `&subject_token_type=urn:ietf:params:oauth:token-type:access_token` +
      `&requested_subject=${requestedSubject}` +
      `&scope=openid`,
  };

  try {
    // Unlike Chapter 10's naked impersonation, a subject_token-based exchange's
    // granted scope is bounded by the subject token's OWN scope — requesting
    // scope=openid here only works because the acting user's token (fetched in
    // the wizard's earlier step) already carries openid itself. Without that,
    // Keycloak silently narrows the result to scope "" and omits the id_token.
    const tokenRes = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
        client_id: SERVICE_CLIENT_ID,
        client_secret: SERVICE_CLIENT_SECRET,
        subject_token: subjectToken,
        subject_token_type: 'urn:ietf:params:oauth:token-type:access_token',
        requested_subject: requestedSubject,
        scope: 'openid',
      }),
    });
    const tokenBody = await tokenRes.json().catch(async () => ({ raw: await tokenRes.text() }));
    if (!tokenRes.ok) {
      return res.status(tokenRes.status).json({ simulated_token_request: simulatedTokenRequest, ...tokenBody });
    }

    // Same quirk as Chapter 10: the resulting access token carries no `sub`
    // claim. Fetch /userinfo server-side with it to prove it genuinely
    // identifies the requested_subject user.
    const userinfoRes = await fetch(USERINFO_ENDPOINT, { headers: { Authorization: `Bearer ${tokenBody.access_token}` } });
    const userinfo = await userinfoRes.json().catch(async () => ({ raw: await userinfoRes.text() }));

    return res.status(200).json({
      simulated_token_request: simulatedTokenRequest,
      userinfo,
      ...tokenBody,
    });
  } catch (err) {
    return res.status(500).json({ error: 'user impersonation exchange failed', detail: String(err) });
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
