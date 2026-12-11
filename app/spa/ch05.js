// Chapter 05 — Identity brokering, as a wizard panel.
// Steps 1-2 are the same PKCE mechanics as Chapter 02, pointed at
// demo-spa-client, with one unavoidable manual hop in between: Keycloak's own
// hosted login page offers "External IdP Demo" as a login choice, and that
// choice (plus authenticating on the external realm) can't be scripted away
// without defeating the point of showing the real broker UI. Step 3 proves the
// login landed in keycloak-demo. Step 4 confirms auto-provisioning happened.
import { renderWizard } from './wizard.js';

const KEYCLOAK_BASE_URL = 'http://localhost:8080';
const REALM = 'keycloak-demo';
const BACKEND_BASE_URL = 'http://localhost:4000';
const AUTH_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/auth`;
const TOKEN_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/token`;
const LOGOUT_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/logout`;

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

export function initCh05() {
  const container = document.getElementById('ch05-wizard');
  const codeFromUrl = new URL(window.location.href).searchParams.get('code');
  const landedViaBroker = sessionStorage.getItem('ch05_pending') === '1';

  renderWizard(container, {
    steps: [
      {
        label: "Log out of any existing keycloak-demo session",
        description:
          'If you\'ve already logged in elsewhere in this app (e.g. Chapter 02), keycloak-demo ' +
          'keeps that SSO session active — clicking straight into Step 2 would silently reuse it ' +
          'and skip the broker choice entirely. Run this first to end that session cleanly, so ' +
          'Step 2 shows a genuinely fresh login page with the "External IdP Demo" button. Safe to ' +
          'run even if you were not already logged in.',
        run: async () => {
          const idTokenHint = sessionStorage.getItem('kc_demo_id_token');
          const params = new URLSearchParams({
            client_id: 'demo-spa-client',
            post_logout_redirect_uri: window.location.origin + '/#ch05',
          });
          if (idTokenHint) {
            params.set('id_token_hint', idTokenHint);
          }
          sessionStorage.removeItem('kc_demo_id_token');
          const logoutUrl = `${LOGOUT_ENDPOINT}?${params.toString()}`;

          window.location.href = logoutUrl;
          return {
            request: { method: 'GET', url: logoutUrl },
            response: { status: 0, body: 'Redirecting your browser to end the keycloak-demo session…' },
          };
        },
      },
      {
        label: "Redirect to keycloak-demo's login page",
        description:
          'Click "Run" to navigate to keycloak-demo\'s login page. Instead of entering a ' +
          'keycloak-demo username/password, click the "External IdP Demo" button to be ' +
          'redirected to external-idp-demo\'s login page.',
        run: async () => {
          const codeVerifier = randomString(64);
          const codeChallenge = base64UrlEncode(await sha256(codeVerifier));
          sessionStorage.setItem('ch05_pkce_code_verifier', codeVerifier);
          sessionStorage.setItem('ch05_pending', '1');

          const params = new URLSearchParams({
            client_id: 'demo-spa-client',
            redirect_uri: redirectUri(),
            response_type: 'code',
            scope: 'openid',
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
            // Force a fresh login screen even if a keycloak-demo SSO session
            // already exists (e.g. from Chapter 02's PKCE panel, or a prior
            // run of this one) — without this, Keycloak silently re-uses the
            // existing session and redirects straight back, never showing
            // the "External IdP Demo" broker choice at all.
            prompt: 'login',
          });
          const authUrl = `${AUTH_ENDPOINT}?${params.toString()}`;

          window.location.href = authUrl;
          return {
            request: { method: 'GET', url: authUrl },
            response: { status: 0, body: 'Redirecting your browser to keycloak-demo’s login page…' },
          };
        },
      },
      {
        label: 'Authenticate as carol on external-idp-demo',
        description:
          'carol / carol-password, entered on external-idp-demo’s own login page ' +
          '(outside this panel’s control — that’s the point: a real external IdP’s login form).',
        run: async () => ({
          request: { method: 'N/A', url: 'external-idp-demo login page (manual step)' },
          response: { status: 200, body: 'Performed manually in the browser, outside this panel.' },
        }),
      },
      {
        label: 'Exchange the authorization code for a keycloak-demo token',
        description: codeFromUrl
          ? 'Runs automatically now that keycloak-demo has redirected back with a code.'
          : 'Run Step 1 first, then complete the broker login — no authorization code is present in the URL yet.',
        autoRun: Boolean(codeFromUrl && landedViaBroker),
        run: async () => {
          const url = new URL(window.location.href);
          const code = url.searchParams.get('code');
          if (!code) {
            throw new Error('No authorization code in the URL — run Step 1 first.');
          }
          const codeVerifier = sessionStorage.getItem('ch05_pkce_code_verifier');
          const params = new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: 'demo-spa-client',
            redirect_uri: redirectUri(),
            code,
            code_verifier: codeVerifier,
          });
          const { status, body } = await formPost(TOKEN_ENDPOINT, params);
          sessionStorage.removeItem('ch05_pending');
          if (body && body.id_token) {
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
      {
        label: 'Confirm carol was auto-provisioned in keycloak-demo',
        description:
          'Looks up carol via the Admin REST API (proxied through the backend) to show her ' +
          'department attribute (flowed in from external-idp-demo) and her federated-identity link.',
        run: async () => {
          const url = `${BACKEND_BASE_URL}/api/admin/users/carol`;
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
