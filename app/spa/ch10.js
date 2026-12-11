// Chapter 10 — Impersonation via legacy Token Exchange (V1), as a wizard panel.
// Unlike Chapter 09's exchange, there's no browser login step: the entire
// exchange is a client-to-client request (client secret + requested_subject,
// no subject_token), so the whole flow runs backend-proxied in one step.
import { renderWizard } from './wizard.js';

const BACKEND_BASE_URL = 'http://localhost:4000';

async function impersonate(authorized) {
  const url = `${BACKEND_BASE_URL}/api/flows/impersonate`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ authorized }),
  });
  const body = await res.json().catch(async () => ({ raw: await res.text() }));
  return {
    request: { method: 'POST', url, body: { authorized } },
    response: { status: res.status, body },
  };
}

export function initCh10() {
  const container = document.getElementById('ch10-wizard');

  renderWizard(container, {
    steps: [
      {
        label: 'Impersonate bob as demo-support-tool-client',
        description:
          'demo-support-tool-client is the only client granted the realm\'s "impersonate" fine-grained ' +
          'admin permission (set up on the realm-management client in realm-exports/keycloak-demo.json). ' +
          'It authenticates with its own secret and names bob directly via requested_subject — no subject ' +
          'token, no prior login. The response includes a userinfo lookup (fetched server-side, since this ' +
          'client has no browser-facing web origins) proving the resulting token genuinely identifies bob.',
        run: () => impersonate(true),
      },
      {
        label: 'Attempt the same impersonation as demo-service-client (denied)',
        description:
          'The identical request, but as demo-service-client — a confidential client with no "impersonate" ' +
          'permission. Keycloak rejects it outright with access_denied, confirming the permission (not just ' +
          'possession of a client secret) is what gates impersonation.',
        run: () => impersonate(false),
      },
    ],
  });
}
