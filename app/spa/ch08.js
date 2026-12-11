// Chapter 08 — Client authentication methods, as a wizard panel.
// Both steps are backend-proxied: client_secret_jwt and private_key_jwt both
// sign a client assertion with a secret/private key that must never reach the
// browser, so the signing happens server-side and the SPA only displays the
// result (plus an illustrative, redacted description of the real request).
import { renderWizard } from './wizard.js';

const BACKEND_BASE_URL = 'http://localhost:4000';

export function initCh08() {
  const secretContainer = document.getElementById('ch08-jwt-secret');
  const keyContainer = document.getElementById('ch08-jwt-key');

  renderWizard(secretContainer, {
    steps: [
      {
        label: 'client_secret_jwt — Client Credentials',
        description:
          'demo-jwt-secret-client authenticates by signing a client assertion JWT with ' +
          'an HMAC (its own client secret as the signing key), instead of sending the ' +
          'secret directly in the request body. The backend builds and signs this ' +
          'assertion — the secret never reaches this browser.',
        run: async () => {
          const url = `${BACKEND_BASE_URL}/api/flows/jwt-secret-auth`;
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

  renderWizard(keyContainer, {
    steps: [
      {
        label: 'private_key_jwt — Client Credentials',
        description:
          'demo-jwt-key-client authenticates by signing a client assertion JWT with an ' +
          'RSA private key; Keycloak verifies it against a public key registered ' +
          'statically on the client (no JWKS endpoint for this demo). The backend holds ' +
          'the private key and signs the assertion — it never reaches this browser.',
        run: async () => {
          const url = `${BACKEND_BASE_URL}/api/flows/jwt-key-auth`;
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
