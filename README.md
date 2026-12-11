# visualizing-keycloak-features

A quick-start tour of Keycloak's major features, for developers evaluating Keycloak. One `podman-compose up` brings up a seeded Keycloak instance plus self-contained stand-ins for an external identity provider and an LDAP server — no external accounts or services required. Each chapter below extends the same realm and the same shared sample app to demonstrate one feature end-to-end.

## Quickstart

```
git clone <this repo>
cd visualizing-keycloak-features
podman-compose up
```

Then open the admin console at http://localhost:8080 and log in with `admin` / `admin`.

## Chapters

1. [Realms, clients, users, roles — the basics](01-realms-and-clients/README.md)
2. [Standard auth flows (Authorization Code + PKCE, Direct Grant/ROPC, Client Credentials)](02-auth-flows/README.md)
3. [Admin console tour](03-admin-console-tour/README.md)
4. [Client scopes](04-client-scopes/README.md)
5. [Identity brokering](05-identity-brokering/README.md)
6. [LDAP federation](06-ldap-federation/README.md)
7. [Authorization services (UMA)](07-authorization-services/README.md)
8. [Client authentication methods (client_secret_jwt, private_key_jwt)](08-client-authentication/README.md)
9. [Token exchange (Standard Token Exchange V2)](09-token-exchange/README.md)
10. [Impersonation (Token exchange V1)](10-impersonation/README.md)
11. [User impersonation (Token exchange V1)](11-user-impersonation/README.md)

Chapters 02 and 04-11 have an interactive step-by-step wizard panel in the shared SPA
(`app/spa/`) alongside their curl walkthroughs.

## Scope

Out of scope for this quick-start: custom themes, SPI extensions/custom providers, clustering/HA and production-hardened deployment.
