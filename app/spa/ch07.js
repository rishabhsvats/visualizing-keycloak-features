// Chapter 07 — Authorization services (UMA), as a wizard panel.
// All three steps run directly in the browser: the base token request and the
// RPT request both authenticate as the user themselves (no client secret
// needed for either), and the final /documents call just presents the RPT.
// Step 2 (the RPT request) is expected to be DENIED for bob x edit — that's
// the point of the demo, not a bug, and the wizard module already renders a
// denied/error outcome without crashing.
import { renderWizard } from './wizard.js';

const KEYCLOAK_BASE_URL = 'http://localhost:8080';
const REALM = 'keycloak-demo';
const BACKEND_BASE_URL = 'http://localhost:4000';
const TOKEN_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/token`;

const USER_PASSWORDS = {
  alice: 'alice-password',
  bob: 'bob-password',
};

// Carries state between steps (each step is re-run independently by the
// wizard module, so the access token / RPT obtained in one step has to be
// stashed somewhere for the next step to pick up).
let lastAccessToken = null;
let lastRpt = null;

async function formPost(url, params, extraHeaders) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(extraHeaders || {}) },
    body: params,
  });
  const body = await res.json().catch(async () => ({ raw: await res.text() }));
  return { status: res.status, body };
}

export function initCh07() {
  const container = document.getElementById('ch07-wizard');
  const userSelect = document.getElementById('ch07-user');
  const scopeSelect = document.getElementById('ch07-scope');

  renderWizard(container, {
    steps: [
      {
        label: 'Request a base access token',
        description:
          'Direct Grant against demo-basics-client for the selected user. Authorization ' +
          'services build on top of a normal access token — this is the same request ' +
          'Chapter 02\'s ROPC panel makes.',
        run: async () => {
          const username = userSelect.value;
          const password = USER_PASSWORDS[username];
          const params = new URLSearchParams({
            client_id: 'demo-basics-client',
            grant_type: 'password',
            username,
            password,
          });
          const { status, body } = await formPost(TOKEN_ENDPOINT, params);
          lastAccessToken = status >= 200 && status < 300 ? body.access_token : null;
          lastRpt = null;
          return {
            request: {
              method: 'POST',
              url: TOKEN_ENDPOINT,
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: params.toString(),
              note: `user=${username}`,
            },
            response: { status, body },
          };
        },
      },
      {
        label: 'Request an RPT for the selected permission',
        description:
          'Same token endpoint, grant_type=urn:ietf:params:oauth:grant-type:uma-ticket, ' +
          'authenticated with the base access token from Step 1 (no client secret needed — ' +
          'the user\'s own token is the credential). Expect this to succeed for alice x view, ' +
          'alice x edit, and bob x view, and to come back DENIED for bob x edit — bob only has ' +
          'the demo-user role, not demo-admin, so documents#edit\'s policy rejects him and no ' +
          'RPT is issued at all. Run Step 1 first if you see a "no access token" error here.',
        run: async () => {
          if (!lastAccessToken) {
            throw new Error('No access token available — run Step 1 first.');
          }
          const scope = scopeSelect.value;
          const params = new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:uma-ticket',
            audience: 'demo-service-client',
            permission: `documents#${scope}`,
          });
          const { status, body } = await formPost(TOKEN_ENDPOINT, params, {
            Authorization: `Bearer ${lastAccessToken}`,
          });
          lastRpt = status >= 200 && status < 300 ? body.access_token : null;
          return {
            request: {
              method: 'POST',
              url: TOKEN_ENDPOINT,
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                Authorization: 'Bearer <base access token from Step 1>',
              },
              body: params.toString(),
              note: `user=${userSelect.value}, permission=documents#${scope}`,
            },
            response: { status, body },
          };
        },
      },
      {
        label: 'Call the backend with the RPT',
        description:
          'GET /documents (for view) or POST /documents (for edit) on the shared backend, ' +
          'presenting the RPT from Step 2 as a bearer token. If Step 2 was denied, there is no ' +
          'RPT to present — nothing to call, which is the expected end state for bob x edit.',
        run: async () => {
          const scope = scopeSelect.value;
          const method = scope === 'edit' ? 'POST' : 'GET';
          const url = `${BACKEND_BASE_URL}/documents`;

          if (!lastRpt) {
            return {
              request: { method, url, note: 'Skipped — no RPT was obtained in Step 2.' },
              response: {
                status: null,
                body: {
                  note:
                    'No RPT available to present. This is expected for bob x edit: Keycloak ' +
                    'denied the RPT request in Step 2, so there is nothing to call the backend ' +
                    'with at all — the denial already happened upstream of the backend.',
                },
              },
            };
          }

          const res = await fetch(url, {
            method,
            headers: { Authorization: `Bearer ${lastRpt}` },
          });
          const body = await res.json().catch(async () => ({ raw: await res.text() }));
          return {
            request: { method, url, headers: { Authorization: 'Bearer <RPT from Step 2>' } },
            response: { status: res.status, body },
          };
        },
      },
    ],
  });
}
