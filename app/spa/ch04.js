// Chapter 04 — Client scopes: the same Direct Grant request, run twice
// against demo-basics-client for alice, once without the optional
// `demo-department` scope and once with it — contrasting the resulting
// token's claims side by side.
import { renderWizard } from './wizard.js';

const KEYCLOAK_BASE_URL = 'http://localhost:8080';
const REALM = 'keycloak-demo';
const TOKEN_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/token`;

async function formPost(url, params) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
  });
  const body = await res.json().catch(async () => ({ raw: await res.text() }));
  return { status: res.status, body };
}

function requestToken(scope) {
  const params = new URLSearchParams({
    client_id: 'demo-basics-client',
    grant_type: 'password',
    username: 'alice',
    password: 'alice-password',
  });
  if (scope) params.set('scope', scope);
  return { params, label: scope ? `scope=${scope}` : '(no scope parameter sent)' };
}

export function initCh04() {
  const container = document.getElementById('ch04-wizard');

  renderWizard(container, {
    steps: [
      {
        label: 'Request a token WITHOUT the demo-department scope',
        description:
          'Direct Grant as alice against demo-basics-client, no scope parameter. ' +
          'demo-department is optional, so it is not included unless asked for.',
        run: async () => {
          const { params, label } = requestToken(null);
          const { status, body } = await formPost(TOKEN_ENDPOINT, params);
          const hasClaim = Boolean(body && body.access_token && body.access_token.split('.').length === 3);
          return {
            request: {
              method: 'POST',
              url: TOKEN_ENDPOINT,
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: params.toString(),
              note: label,
            },
            response: { status, body, note: hasClaim ? 'Check the decoded token below — expect no "department" claim.' : undefined },
          };
        },
      },
      {
        label: 'Request a token WITH the demo-department scope',
        description:
          'Same request, with "demo-department" added to the scope parameter. ' +
          'Compare this decoded token to Step 1 — only the scope parameter changed.',
        run: async () => {
          const { params, label } = requestToken('openid demo-department');
          const { status, body } = await formPost(TOKEN_ENDPOINT, params);
          return {
            request: {
              method: 'POST',
              url: TOKEN_ENDPOINT,
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: params.toString(),
              note: label,
            },
            response: { status, body, note: 'Check the decoded token below — expect "department": "Platform Engineering" and "scope" to include demo-department.' },
          };
        },
      },
    ],
  });
}
