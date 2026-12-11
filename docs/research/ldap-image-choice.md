# Research: LDAP image choice for podman-compose

Resolves [Research: choose LDAP image for podman-compose](https://github.com/rishabhsvats/visualizing-keycloak-features/issues/3).

## Question

Which OpenLDAP container image should the LDAP federation chapter use under `podman-compose`, and how should it be seeded?

## Candidates considered

- `osixia/openldap` (the classic/widely-referenced image)
- `osixia/container-openldap` (the project's v2 successor)
- `bitnami/openldap`

## Findings

### osixia/openldap is unmaintained

The original `osixia/docker-openldap` image (tag `1.5.0`) has not been meaningfully updated since ~Feb 2021 and still ships OpenLDAP 2.4.57, which is end-of-life. Downstream users have flagged this directly:

- OpenCTI-Platform issue: "The osixia/openldap:1.5.0 Docker image has not been updated for over three years, resulting in a significant number of unaddressed vulnerabilities." ([OpenCTI-Platform/opencti#10227](https://github.com/OpenCTI-Platform/opencti/issues/10227))
- A 2025 follow-up: "This image has been unmaintained for over 4 years and must be replaced by a more recent implementation such as 'bitnami/openldap'." ([OpenCTI-Platform/opencti#10335](https://github.com/OpenCTI-Platform/opencti/issues/10335))
- The companion `osixia/docker-openldap-backup` repo was formally archived by its owner and is now read-only ([osixia/docker-openldap-backup](https://github.com/osixia/docker-openldap-backup)).

A v2 successor project exists, `osixia/container-openldap` ([github.com/osixia/container-openldap](https://github.com/osixia/container-openldap)), with newer tags (e.g. `2.6.15`), but the README marks the v1 branch deprecated and directs users toward alternatives generally. Given the churn and the explicit community recommendation to move to Bitnami, it's not worth building this project's one LDAP chapter on the osixia lineage.

### bitnami/openldap: actively maintained, LDIF-seedable, rootless-podman friendly

`bitnami/openldap` ([bitnami/containers](https://github.com/bitnami/containers/blob/main/bitnami/openldap/README.md)) is actively maintained and documents exactly the seeding mechanism this project needs:

- **`LDAP_CUSTOM_LDIF_DIR`** (default `/ldifs`): point it at a directory of LDIF files to bootstrap the directory tree. Files load in alphanumeric order, so naming them `01-ou.ldif`, `02-groups.ldif`, `03-users.ldif` controls ordering.
- LDIFs here may only contain content under the base DN (`LDAP_ROOT`); they cannot set `cn=config`. For slapd-config-level settings, the image also supports `/docker-entrypoint-initdb.d/` (LDIF or executable `.sh`, applied via `slapadd` before `slapd` starts — note `slapadd`-style LDIF has no `changetype: modify` directives, unlike `ldapadd`-style).
- When `LDAP_CUSTOM_LDIF_DIR` is set, the default tree generated from `LDAP_USERS`/`LDAP_PASSWORDS`/`LDAP_USER_DC`/`LDAP_GROUP` is skipped — set `LDAP_ROOT` to match the base DN used inside the custom LDIF so `olcSuffix` lines up.
- To persist data across restarts, mount a volume at `/bitnami/openldap`.

**Rootless podman**: a documented walkthrough runs this image rootless with `podman run`, mounting a local `./ldifs` directory to `/ldifs` with the SELinux `:Z` label and setting `LDAP_ALLOW_ANON_BINDING=false` plus `LDAP_CUSTOM_LDIF_DIR=/ldifs` — confirmed working, logs show "Loading custom LDIF files..." ([Quick start OpenLDAP with podman](https://medium.com/@rishabhsvats/quick-start-openldap-with-podman-a50042cd6e65)). The image also runs as non-root by default, which matches Podman's rootless model better than images that assume root inside the container.

## Recommendation

Use **`bitnami/openldap`** (latest tag, pinned to a specific version once the compose file is written — verify current tag on Docker Hub at scaffolding time) for the LDAP federation chapter.

**Seeding approach**: bootstrap LDIF via `LDAP_CUSTOM_LDIF_DIR`. In `podman-compose.yml`, mount a repo-local `./06-ldap-federation/ldifs/` directory to `/ldifs` using the `:Z` SELinux label (required for rootless Podman with SELinux-enforcing hosts), set `LDAP_ROOT` to the demo base DN (e.g. `dc=keycloak-demo,dc=local`), `LDAP_ADMIN_USERNAME`/`LDAP_ADMIN_PASSWORD` for the admin bind, and `LDAP_CUSTOM_LDIF_DIR=/ldifs`. Name LDIF files with numeric prefixes (`01-ou.ldif`, `02-users.ldif`) so organizational units load before the users that reference them. Persist state with a named volume at `/bitnami/openldap` if the chapter needs restarts to retain data (optional for a quick-start demo that re-seeds each run).
