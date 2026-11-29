# Portal full-history Gitleaks review — 2026-11-29

The full-history Gitleaks run for `sistemarecrutsmento/vagas` reported 21 fingerprinted candidates. Each finding was inspected by exact commit/path/line without printing token/key values. They are test fixtures, namespace literals, or public key material; no live private key or active auth credential was identified.

- Eight findings on line 3 of terminal scripts are constant localStorage/IndexedDB namespace and object-store labels (for example, identifiers for the kiosk app, offline queue and key/template stores), not the terminal's device secret. The actual device key is a user-supplied runtime configuration value, not embedded in these findings.
- `candidato/push.js:4` is the VAPID application-server public key used by Web Push subscription creation. It is designed to be public; no private VAPID key is present in this JavaScript.
- Eleven historical JWT fixtures in `set-token*.html`, `dbg-perfil*.html`, `teste-save.html`, and `_test_inscricao.html` all decode to the same expired token claims: HS256 header, only `email`, `exp`, `iat`, and `tipo` claims, no subject/issuer/audience, expiration 2026-08-16. These files are not present at current main and all exact production-root URLs checked return 404. They cannot be replayed after expiry. No API signing secret is in the repository.
- `admin/testes-seguranca/index.html:72` is a test harness's explicitly named `fake` token used only to test that the separate recruitment API rejects a fabricated bearer token. Its payload lacks subject, issuer, audience and expiration, and it is not a production login credential. The static page is an old recruitment-system diagnostic, not the Certus portal, and the page currently remains served at `/admin/testes-seguranca/index.html`; its removal needs product-owner confirmation because it is outside the Certus application scope.

`.gitleaksignore` contains only these 21 exact commit/path/rule/line fingerprints. The pinned, full-history scan remains active and will fail on a new location or changed finding. Candidate values are never printed in CI summaries.

Scope: reachable commit history of the static portal repo. This review does not inspect Actions secrets, third-party VAPID private keys, other repositories, issues, or unreachable Git objects.
