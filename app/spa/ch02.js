// Chapter 02 — Standard auth flows, as three wizard panels:
//   1. Authorization Code + PKCE (demo-spa-client, public, browser-driven)
//   2. Direct Grant / ROPC (demo-basics-client, public, browser-driven)
//   3. Client Credentials (demo-service-client, confidential, proxied through
//      the backend since it needs a client secret)
import { renderWizard } from './wizard.js';

const KEYCLOAK_BASE_URL = 'http://localhost:8080';
const REALM = 'keycloak-demo';
const BACKEND_BASE_URL = 'http://localhost:4000';
const AUTH_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/auth`;
const TOKEN_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/token`;

const PASSWORDS = { alice: 'alice-password', bob: 'bob-password' };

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

function renderPkceWizard() {
  const container = document.getElementById('ch02-pkce');
  const codeFromUrl = new URL(window.location.href).searchParams.get('code');
  // Chapter 05 also redirects through this same PKCE dance (same redirect_uri,
  // same `code` query param) for its own brokered-login panel. Without this
  // flag, both panels' "exchange code" steps would autoRun on return and race
  // to consume the same one-time-use authorization code.
  const pendingHere = sessionStorage.getItem('ch02_pending') === '1';

  renderWizard(container, {
    steps: [
      {
        label: "Redirect to Keycloak's authorization endpoint with a PKCE challenge",
        description:
          'Click "Run" to generate a PKCE code_verifier/code_challenge pair and navigate to Keycloak. ' +
          'Log in as alice / alice-password, and you will land back here for Step 2.',
        run: async () => {
          const codeVerifier = randomString(64);
          const codeChallenge = base64UrlEncode(await sha256(codeVerifier));
          sessionStorage.setItem('pkce_code_verifier', codeVerifier);
          sessionStorage.setItem('ch02_pending', '1');

          const params = new URLSearchParams({
            client_id: 'demo-spa-client',
            redirect_uri: redirectUri(),
            response_type: 'code',
            scope: 'openid',
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
            // Force a fresh login screen even if a keycloak-demo SSO session
            // already exists (e.g. from a prior run of this panel, or from
            // Chapter 05's brokered-login panel) — otherwise Keycloak silently
            // re-uses whichever session is active instead of showing the
            // login form for alice.
            prompt: 'login',
          });
          const authUrl = `${AUTH_ENDPOINT}?${params.toString()}`;

          // Navigating away interrupts this promise; the request/response
          // below is shown only if the browser blocks the redirect.
          window.location.href = authUrl;
          return {
            request: { method: 'GET', url: authUrl },
            response: { status: 0, body: 'Redirecting your browser to Keycloak…' },
          };
        },
      },
      {
        label: 'Exchange the authorization code for tokens',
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
          const codeVerifier = sessionStorage.getItem('pkce_code_verifier');
          const params = new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: 'demo-spa-client',
            redirect_uri: redirectUri(),
            code,
            code_verifier: codeVerifier,
          });
          const { status, body } = await formPost(TOKEN_ENDPOINT, params);
          sessionStorage.removeItem('ch02_pending');
          if (body && body.id_token) {
            // Shared across chapters so a "log out" step elsewhere (Chapter 05)
            // can end this same SSO session cleanly via id_token_hint.
            sessionStorage.setItem('kc_demo_id_token', body.id_token);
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
    ],
  });
}

function renderRopcWizard() {
  const container = document.getElementById('ch02-ropc');
  const userSelect = document.getElementById('ch02-ropc-user');

  renderWizard(container, {
    steps: [
      {
        label: 'Request a token via Direct Grant / ROPC',
        description: 'Uses the username/password selected above, sent directly to the token endpoint — no redirect, no browser login page.',
        run: async () => {
          const username = userSelect.value;
          const password = PASSWORDS[username];
          const params = new URLSearchParams({
            client_id: 'demo-basics-client',
            grant_type: 'password',
            username,
            password,
          });
          const { status, body } = await formPost(TOKEN_ENDPOINT, params);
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
    ],
  });
}

function renderClientCredentialsWizard() {
  const container = document.getElementById('ch02-client-credentials');

  renderWizard(container, {
    steps: [
      {
        label: 'Request a Client Credentials token (proxied through the backend)',
        description:
          "demo-service-client is confidential — its secret never reaches the browser. " +
          'The backend performs the grant server-side and returns the result.',
        run: async () => {
          const url = `${BACKEND_BASE_URL}/api/flows/client-credentials`;
          const res = await fetch(url);
          const body = await res.json().catch(async () => ({ raw: await res.text() }));
          return {
            request: { method: 'GET', url },
            response: { status: res.status, body },
          };
        },
      },
    ],
  });
}

export function initCh02() {
  renderPkceWizard();
  renderRopcWizard();
  renderClientCredentialsWizard();
}
