# Chapter 06: LDAP federation

Demonstrates Keycloak's LDAP user federation: users living in an external directory, not in Keycloak's own database, can log in to `keycloak-demo` directly.

**Try it in the UI**: once the stack and the sample SPA are running (see below), open `http://localhost:5173/#ch06` for a click-through version of the steps below — trigger the sync, log in as the federated user, and confirm federation, each as a distinct step.

## Setup

Bring up the stack from the repo root (see the [root README](../README.md#quickstart) for the full Quickstart):

```
podman-compose up -d
```

This brings up a self-contained OpenLDAP server (seeded from `../ldap/ldifs/`) alongside Keycloak, and registers it as a read-only LDAP user storage provider (`demo-ldap`) on the `keycloak-demo` realm.

## What's in the realm

- **LDAP server**: a `bitnamilegacy/openldap` container seeded with the tree `dc=keycloak-demo,dc=local` → `ou=people` → two users, `dave` (`dave-password`) and `erin` (`erin-password`), via the LDIF files in `../ldap/ldifs/` (`00-base.ldif`, `01-ou.ldif`, `02-users.ldif`).
- **LDAP federation provider**: `demo-ldap`, a read-only (`editMode: READ_ONLY`) LDAP user storage provider on `keycloak-demo`, connecting to `ldap://ldap:1389` (the compose service name — Keycloak talks to LDAP over the container network, not `localhost`), searching for users under `ou=people,dc=keycloak-demo,dc=local`, matching Keycloak usernames to the LDAP `uid` attribute. It maps `uid` → username, `givenName` → first name, `sn` → last name, and `mail` → email.
- Sync is manual (`fullSyncPeriod`/`changedSyncPeriod` set to `-1`, i.e. no periodic sync) — this quick-start triggers a one-off full sync explicitly rather than waiting on a schedule, so the chapter doesn't depend on timing.

## 1. Trigger an LDAP sync

Unlike the realm's roles, clients, and users, an LDAP sync is an action, not something the realm-export can declare — it has to be triggered after the realm imports. Do that via `kcadm.sh` inside the Keycloak container:

```
podman exec visualizing-keycloak-features_keycloak_1 \
  /opt/keycloak/bin/kcadm.sh config credentials \
  --server http://localhost:8080 --realm master --user admin --password admin

COMPONENT_ID=$(podman exec visualizing-keycloak-features_keycloak_1 \
  /opt/keycloak/bin/kcadm.sh get components -r keycloak-demo \
  --query name=demo-ldap --fields id --format csv --noquotes)

TOKEN=$(curl -s -X POST http://localhost:8080/realms/master/protocol/openid-connect/token \
  -d client_id=admin-cli -d username=admin -d password=admin -d grant_type=password \
  | python3 -c "import sys, json; print(json.load(sys.stdin)['access_token'])")

curl -s -X POST "http://localhost:8080/admin/realms/keycloak-demo/user-storage/$COMPONENT_ID/sync?action=triggerFullSync" \
  -H "Authorization: Bearer $TOKEN"
```

**Expected result**: `{"ignored":false,"added":2,"updated":0,"removed":0,"failed":0,"status":"2 imported users, 0 updated users"}` — `dave` and `erin` are now federated Keycloak users.

(The same sync can be triggered from the admin console: *User federation* → `demo-ldap` → *Synchronize all users*.)

## 2. Log in as a federated user

```
curl -s -X POST http://localhost:8080/realms/keycloak-demo/protocol/openid-connect/token \
  -d client_id=demo-basics-client \
  -d grant_type=password \
  -d username=dave \
  -d password=dave-password \
  | python3 -c "import sys, json; print(json.load(sys.stdin)['access_token'])"
```

**Expected result**: a normal access token comes back — `dave` authenticates exactly like a native Keycloak user, even though the password check happened against LDAP, not Keycloak's own credential store.

## 3. Confirm the user is federated, not native

```
TOKEN=$(curl -s -X POST http://localhost:8080/realms/master/protocol/openid-connect/token \
  -d client_id=admin-cli -d username=admin -d password=admin -d grant_type=password \
  | python3 -c "import sys, json; print(json.load(sys.stdin)['access_token'])")

curl -s "http://localhost:8080/admin/realms/keycloak-demo/users?username=dave" \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool
```

**Expected result**: the user's `federationLink` is set to the `demo-ldap` component ID, and `attributes.LDAP_ENTRY_DN` shows the LDAP distinguished name (`uid=dave,ou=people,dc=keycloak-demo,dc=local`) — confirming the record is sourced from LDAP, not stored natively in Keycloak.

The same can be seen in the admin console: *Users* → `dave` — the user detail page shows it's federated from `demo-ldap`, and the *Credentials* tab offers no password-reset action since credentials are managed by the LDAP server (`editMode: READ_ONLY`).

## Cleanup

```
podman-compose down
```
