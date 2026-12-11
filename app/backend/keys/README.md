# Demo keys — throwaway, do not reuse

`demo-jwt-key-client-private.pem` is an RSA keypair generated once for Chapter 08's
`private_key_jwt` client-authentication demo. It is committed to the repo on purpose,
for reproducibility of a local quick-start — **never reuse this key, or this pattern
of committing a private key, for anything beyond this throwaway local demo.** The
matching public key is registered directly on `demo-jwt-key-client` in
`realm-exports/keycloak-demo.json` (`jwt.credential.public.key`).

Regenerate with:

```
openssl genrsa -out demo-jwt-key-client-private.pem 2048
openssl rsa -in demo-jwt-key-client-private.pem -pubout
```
