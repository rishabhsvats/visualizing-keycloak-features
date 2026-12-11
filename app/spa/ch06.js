// Chapter 06 — LDAP federation, as a wizard panel.
// Step 1 needs the realm admin's credentials (backend-proxied). Step 2 runs
// directly in the browser (demo-basics-client is public, no secret needed).
// Step 3 is backend-proxied again, reusing the same Admin REST lookup
// Chapter 05 built.
import { renderWizard } from './wizard.js';

const KEYCLOAK_BASE_URL = 'http://localhost:8080';
const REALM = 'keycloak-demo';
const BACKEND_BASE_URL = 'http://localhost:4000';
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

export function initCh06() {
  const container = document.getElementById('ch06-wizard');

  renderWizard(container, {
    steps: [
      {
        label: 'Trigger a full LDAP sync',
        description:
          'Proxied through the backend, since triggering a sync needs the realm admin\'s own ' +
          'credentials. Safe to run more than once: a clean run reports 2 imported users; a ' +
          're-run reports them as updated instead, not imported again.',
        run: async () => {
          const url = `${BACKEND_BASE_URL}/api/ldap/sync`;
          const res = await fetch(url, { method: 'POST' });
          const body = await res.json().catch(async () => ({ raw: await res.text() }));
          return {
            request: { method: 'POST', url },
            response: { status: res.status, body },
          };
        },
      },
      {
        label: 'Log in as dave, a federated LDAP user',
        description:
          'Direct Grant against demo-basics-client, run directly from the browser — dave ' +
          'authenticates exactly like a native Keycloak user, even though the password check ' +
          'happens against LDAP.',
        run: async () => {
          const params = new URLSearchParams({
            client_id: 'demo-basics-client',
            grant_type: 'password',
            username: 'dave',
            password: 'dave-password',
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
      {
        label: 'Confirm dave is federated, not native',
        description:
          'Looks up dave via the Admin REST API (proxied through the backend) — expect ' +
          'federationLink set to demo-ldap\'s component id, and attributes.LDAP_ENTRY_DN ' +
          'showing his LDAP distinguished name.',
        run: async () => {
          const url = `${BACKEND_BASE_URL}/api/admin/users/dave`;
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
