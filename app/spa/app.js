// Hash-based chapter nav (no router library) + Chapter 02's Authorization Code
// + PKCE flow, now rendering into the #ch02 section instead of a single
// page-wide output. Other chapters' wizard panels are wired in by their own
// tickets; their sections are placeholders until then.
const KEYCLOAK_BASE_URL = 'http://localhost:8080';
const REALM = 'keycloak-demo';
const CLIENT_ID = 'demo-spa-client';
const REDIRECT_URI = window.location.origin + '/';

const AUTH_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/auth`;
const TOKEN_ENDPOINT = `${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/token`;

const ch02Output = document.getElementById('ch02-output');
const loginButton = document.getElementById('login');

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
  const data = new TextEncoder().encode(input);
  return crypto.subtle.digest('SHA-256', data);
}

function decodeJwtPayload(jwt) {
  const payload = jwt.split('.')[1];
  const padded = payload.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(padded));
}

async function startLogin() {
  const codeVerifier = randomString(64);
  const codeChallenge = base64UrlEncode(await sha256(codeVerifier));
  sessionStorage.setItem('pkce_code_verifier', codeVerifier);

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: 'openid',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  window.location.href = `${AUTH_ENDPOINT}?${params.toString()}`;
}

async function exchangeCodeForToken(code) {
  const codeVerifier = sessionStorage.getItem('pkce_code_verifier');
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    code,
    code_verifier: codeVerifier,
  });

  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!res.ok) {
    throw new Error(`token exchange failed: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

async function initPkceCallback() {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  if (!code) {
    ch02Output.innerHTML = '<pre>Not logged in.</pre>';
    return;
  }

  try {
    const tokens = await exchangeCodeForToken(code);
    const claims = decodeJwtPayload(tokens.access_token);
    ch02Output.innerHTML =
      '<pre>Logged in via Authorization Code + PKCE.\n\nDecoded access token claims:\n' +
      JSON.stringify(claims, null, 2) +
      '</pre>';
    window.history.replaceState({}, document.title, '/' + window.location.hash);
  } catch (err) {
    ch02Output.innerHTML = '<pre>Login failed: ' + err.message + '</pre>';
  }
}

loginButton.addEventListener('click', startLogin);

// --- Hash-based chapter nav ---
const sections = Array.from(document.querySelectorAll('.chapter-section'));
const navLinks = Array.from(document.querySelectorAll('.chapter-nav a'));
const DEFAULT_CHAPTER = 'ch02';

function showChapter(id) {
  const target = sections.some((s) => s.id === id) ? id : DEFAULT_CHAPTER;
  sections.forEach((s) => s.classList.toggle('active', s.id === target));
  navLinks.forEach((a) => a.classList.toggle('active', a.dataset.chapter === target));
}

window.addEventListener('hashchange', () => showChapter(window.location.hash.slice(1)));
showChapter(window.location.hash.slice(1) || DEFAULT_CHAPTER);

initPkceCallback();
