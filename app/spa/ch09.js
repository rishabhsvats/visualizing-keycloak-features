// Chapter 09 — Standard Token Exchange (V2), as a wizard panel.
// Step 1 logs alice in as demo-spa-client (Authorization Code + PKCE, browser-
// driven, same mechanic as Chapter 02's PKCE panel but with its own
// sessionStorage keys so the two panels' autoRun code-exchange steps don't
// race each other on return from Keycloak). Step 2 is backend-proxied, since
// the actual exchange needs demo-service-client's secret. Step 3 proves the
// exchanged token actually works against a demo-service-client-protected
// endpoint.
import { renderWizard } from './wizard.js';

const KEYCLOAK_BASE_URL = 'http://localhost:8080';
const REALM = 'keycloak-demo';
const BACKEND_BASE_URL = 'http://localhost:4000';
const AUTH_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/auth`;
const TOKEN_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/token`;

function base64UrlEncode(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function randomString(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes.buffer);
}

async function sha256(input) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
}

async function formPost(url, params) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
  });
  const body = await res.json().catch(async () => ({ raw: await res.text() }));
  return { status: res.status, body };
}

function redirectUri() {
  return window.location.origin + '/';
}

export function initCh09() {
  const container = document.getElementById('ch09-wizard');
  const codeFromUrl = new URL(window.location.href).searchParams.get('code');
  const pendingHere = sessionStorage.getItem('ch09_pending') === '1';

  renderWizard(container, {
    steps: [
      {
        label: "Log in as alice via demo-spa-client (Authorization Code + PKCE)",
        description:
          'demo-spa-client carries an audience mapper that includes demo-service-client in every ' +
          'token it issues — a prerequisite for Step 2\'s exchange, which only works if the ' +
          'exchanging client (demo-service-client) is already present in the subject token\'s own ' +
          '`aud` claim.',
        run: async () => {
          const codeVerifier = randomString(64);
          const codeChallenge = base64UrlEncode(await sha256(codeVerifier));
          sessionStorage.setItem('ch09_pkce_code_verifier', codeVerifier);
          sessionStorage.setItem('ch09_pending', '1');

          const params = new URLSearchParams({
            client_id: 'demo-spa-client',
            redirect_uri: redirectUri(),
            response_type: 'code',
            scope: 'openid',
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
            prompt: 'login',
          });
          const authUrl = `${AUTH_ENDPOINT}?${params.toString()}`;

          window.location.href = authUrl;
          return {
            request: { method: 'GET', url: authUrl },
            response: { status: 0, body: 'Redirecting your browser to Keycloak…' },
          };
        },
      },
      {
        label: 'Exchange the authorization code for alice\'s demo-spa-client token',
        description: codeFromUrl
          ? 'Runs automatically now that Keycloak has redirected back with a code.'
          : 'Run Step 1 first — no authorization code is present in the URL yet.',
        autoRun: Boolean(codeFromUrl && pendingHere),
        run: async () => {
          const url = new URL(window.location.href);
          const code = url.searchParams.get('code');
          if (!code) {
            throw new Error('No authorization code in the URL — run Step 1 first.');
          }
          const codeVerifier = sessionStorage.getItem('ch09_pkce_code_verifier');
          const params = new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: 'demo-spa-client',
            redirect_uri: redirectUri(),
            code,
            code_verifier: codeVerifier,
          });
          const { status, body } = await formPost(TOKEN_ENDPOINT, params);
          sessionStorage.removeItem('ch09_pending');
          if (body && body.access_token) {
            sessionStorage.setItem('ch09_spa_access_token', body.access_token);
          }
          window.history.replaceState({}, document.title, '/' + window.location.hash);
          return {
            request: {
              method: 'POST',
              url: TOKEN_ENDPOINT,
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: params.toString(),
            },
            response: { status, body },
          };
        },
      },
      {
        label: 'Exchange alice\'s token for one audienced to demo-service-client (backend-proxied)',
        description:
          'demo-service-client is the only client with "Standard token exchange" enabled — it ' +
          'presents its own secret plus alice\'s subject token and asks for a token audienced to ' +
          'itself. The backend performs this call, since it needs the secret; the resulting token\'s ' +
          '`azp` changes to demo-service-client while `sub` stays alice.',
        run: async () => {
          const subjectToken = sessionStorage.getItem('ch09_spa_access_token');
          if (!subjectToken) {
            throw new Error('No access token from Step 2 yet — run Steps 1-2 first.');
          }
          const url = `${BACKEND_BASE_URL}/api/flows/token-exchange`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subject_token: subjectToken }),
          });
          const body = await res.json().catch(async () => ({ raw: await res.text() }));
          if (body && body.access_token) {
            sessionStorage.setItem('ch09_exchanged_token', body.access_token);
          }
          return {
            request: { method: 'POST', url, body: { subject_token: subjectToken } },
            response: { status: res.status, body },
          };
        },
      },
      {
        label: 'Call the backend with the exchanged token',
        description:
          'GET /internal/ping validates the bearer token via introspection — expect azp/client_id ' +
          'to now read demo-service-client, confirming the exchanged token is genuinely usable ' +
          'against a demo-service-client-protected endpoint.',
        run: async () => {
          const exchangedToken = sessionStorage.getItem('ch09_exchanged_token');
          if (!exchangedToken) {
            throw new Error('No exchanged token from Step 3 yet — run Steps 1-3 first.');
          }
          const url = `${BACKEND_BASE_URL}/internal/ping`;
          const res = await fetch(url, { headers: { Authorization: `Bearer ${exchangedToken}` } });
          const body = await res.json().catch(async () => ({ raw: await res.text() }));
          return {
            request: { method: 'GET', url, headers: { Authorization: `Bearer ${exchangedToken}` } },
            response: { status: res.status, body },
          };
        },
      },
    ],
  });
}
