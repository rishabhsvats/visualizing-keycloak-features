# Sample SPA

Minimal framework-light single-page app (plain HTML/JS, no build step) used in
Chapter 02 to demonstrate the Authorization Code + PKCE flow against the
`demo-spa-client` client: clicking "Log in" redirects to Keycloak, the callback
exchanges the returned code for tokens using PKCE (no client secret), and the
decoded access token's claims are displayed.

## Run

```
cd app/spa
node serve.js
```

Serves on `http://localhost:5173` — matches the `demo-spa-client` redirect URI
in `realm-exports/keycloak-demo.json`.
