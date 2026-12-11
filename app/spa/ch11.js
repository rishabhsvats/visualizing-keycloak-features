// Chapter 11 — User-to-user impersonation via the legacy Token Exchange V1
// grant, but with a subject_token present this time (unlike Chapter 10's
// client-to-user "naked" impersonation). Step 1-2 log alice in as
// demo-spa-client (Authorization Code + PKCE, own sessionStorage keys so this
// panel's autoRun doesn't race Chapter 02/09's own code-exchange steps). Step
// 3 is backend-proxied, since the actual exchange needs demo-service-client's
// secret. Step 4 fetches bob's own token via Direct Grant/ROPC against
// demo-basics-client (public, no secret needed, same mechanic as Chapter 02's
// ROPC panel) so Step 5 can repeat the exchange as bob and show the denial.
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

async function impersonateUser(subjectToken, requestedSubject) {
  const url = `${BACKEND_BASE_URL}/api/flows/impersonate-user`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subject_token: subjectToken, requested_subject: requestedSubject }),
  });
  const body = await res.json().catch(async () => ({ raw: await res.text() }));
  return {
    request: { method: 'POST', url, body: { subject_token: subjectToken, requested_subject: requestedSubject } },
    response: { status: res.status, body },
  };
}

export function initCh11() {
  const container = document.getElementById('ch11-wizard');
  const codeFromUrl = new URL(window.location.href).searchParams.get('code');
  const pendingHere = sessionStorage.getItem('ch11_pending') === '1';

  renderWizard(container, {
    steps: [
      {
        label: 'Log in as alice via demo-spa-client (Authorization Code + PKCE)',
        description:
          'alice holds the demo-admin realm role. The realm\'s "impersonate" fine-grained admin ' +
          'permission (realm-exports/keycloak-demo.json\'s realm-management client) now grants that role ' +
          'the right to impersonate end users, alongside Chapter 10\'s client-based grant.',
        run: async () => {
          const codeVerifier = randomString(64);
          const codeChallenge = base64UrlEncode(await sha256(codeVerifier));
          sessionStorage.setItem('ch11_pkce_code_verifier', codeVerifier);
          sessionStorage.setItem('ch11_pending', '1');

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
            response: { status: 0, body: 'Redirecting your browser to Keycloak… log in as alice / alice-password.' },
          };
        },
      },
      {
        label: "Exchange the authorization code for alice's demo-spa-client token",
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
          const codeVerifier = sessionStorage.getItem('ch11_pkce_code_verifier');
          const params = new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: 'demo-spa-client',
            redirect_uri: redirectUri(),
            code,
            code_verifier: codeVerifier,
          });
          const { status, body } = await formPost(TOKEN_ENDPOINT, params);
          sessionStorage.removeItem('ch11_pending');
          if (body && body.access_token) {
            sessionStorage.setItem('ch11_alice_access_token', body.access_token);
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
        label: "Impersonate bob using alice's token (backend-proxied)",
        description:
          "demo-service-client exchanges alice's access token (as subject_token) plus requested_subject=bob " +
          'for a token acting as bob. Keycloak checks the "impersonate" permission against the user the ' +
          'subject_token represents (alice), not the exchanging client — the response includes a userinfo ' +
          "lookup (fetched server-side) proving the resulting token genuinely identifies bob.",
        run: async () => {
          const subjectToken = sessionStorage.getItem('ch11_alice_access_token');
          if (!subjectToken) {
            throw new Error("No access token from alice's login yet — run Steps 1-2 first.");
          }
          return impersonateUser(subjectToken, 'bob');
        },
      },
      {
        label: "Get bob's own token via Direct Grant/ROPC (demo-basics-client)",
        description:
          "To show the denial, bob needs his own access token to present as subject_token. demo-basics-client " +
          "is a public client with Direct Grant enabled, and already carries demo-service-client in its " +
          "issued tokens' audience — a prerequisite for any exchange, same as Chapter 09 found.",
        run: async () => {
          const params = new URLSearchParams({
            client_id: 'demo-basics-client',
            grant_type: 'password',
            username: 'bob',
            password: 'bob-password',
            // A subject_token-based exchange's granted scope is bounded by the
            // subject token's own scope — without requesting openid here, the
            // later exchange step would silently narrow to scope "" (no id_token).
            scope: 'openid',
          });
          const { status, body } = await formPost(TOKEN_ENDPOINT, params);
          if (body && body.access_token) {
            sessionStorage.setItem('ch11_bob_access_token', body.access_token);
          }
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
        label: 'Attempt the same impersonation as bob (denied)',
        description:
          'The identical exchange, but with bob\'s own token as subject_token — bob lacks the demo-admin ' +
          'role, so neither of the "impersonate" permission\'s policies grants him, and Keycloak rejects the ' +
          'request with access_denied.',
        run: async () => {
          const subjectToken = sessionStorage.getItem('ch11_bob_access_token');
          if (!subjectToken) {
            throw new Error("No access token for bob yet — run Step 4 first.");
          }
          return impersonateUser(subjectToken, 'alice');
        },
      },
    ],
  });
}
