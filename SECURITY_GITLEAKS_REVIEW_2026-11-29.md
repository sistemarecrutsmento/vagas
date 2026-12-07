# Portal full-history Gitleaks review — 2026-11-29

The full-history Gitleaks run for `sistemarecrutsmento/vagas` reported 21 fingerprinted candidates. Each finding was inspected by exact commit/path/line without printing token/key values. They are test fixtures, namespace literals, or public key material; no live private key or active auth credential was identified.

- Eight findings on line 3 of terminal scripts are constant localStorage/IndexedDB namespace and object-store labels (for example, identifiers for the kiosk app, offline queue and key/template stores), not the terminal's device secret. The actual device key is a user-supplied runtime configuration value, not embedded in these findings.
- `candidato/push.js:4` is the VAPID application-server public key used by Web Push subscription creation. It is designed to be public; no private VAPID key is present in this JavaScript.
- Eleven historical JWT fixtures in `set-token*.html`, `dbg-perfil*.html`, `teste-save.html`, and `_test_inscricao.html` all decode to the same expired token claims: HS256 header, only `email`, `exp`, `iat`, and `tipo` claims, no subject/issuer/audience, expiration 2026-08-16. These files are not present at current main and all exact production-root URLs checked return 404. They cannot be replayed after expiry. No API signing secret is in the repository.
- `admin/testes-seguranca/index.html:72` is a test harness's explicitly named `fake` token used only to test that the separate recruitment API rejects a fabricated bearer token. Its payload lacks subject, issuer, audience and expiration, and it is not a production login credential. The static page is an old recruitment-system diagnostic, not the Certus portal, and the page currently remains served at `/admin/testes-seguranca/index.html`; its removal needs product-owner confirmation because it is outside the Certus application scope.

`.gitleaksignore` contains only these 21 exact commit/path/rule/line fingerprints. The pinned, full-history scan remains active and will fail on a new location or changed finding. Candidate values are never printed in CI summaries.

Scope: reachable commit history of the static portal repo. This review does not inspect Actions secrets, third-party VAPID private keys, other repositories, issues, or unreachable Git objects.


## Revalidation of the current full-history scan — 2026-12-07

The current scan reports 21 exact fingerprints. These entries are fingerprint-scoped; Gitleaks remains pinned and scans all reachable history. A new occurrence at another commit/path/line remains a failure.

### Confirmed non-secret false positives (9 fingerprints)
- Eight `generic-api-key` matches are static namespace constants: seven in `certus/terminal.js` and one in the legacy root `terminal.js`. In `certus/terminal.js`, the matched `OFFLINE_DB` constant is passed to `indexedDB.open(...)` as a local database name, not a device credential. In legacy `terminal.js`, the matched literal is the fixed localStorage namespace used only by `getItem`, `setItem`, and `removeItem`; the actual `device_key` is supplied in runtime configuration and is a different field. Exact fingerprints:
  - `db6e220834d2e4133b5000cd670b152b64a4dff7:certus/terminal.js:generic-api-key:3`
  - `a3feb247212afdfcfc9e68385ac7f9f8bc751a32:certus/terminal.js:generic-api-key:3`
  - `037b83a86913f293147d51501f2691a53874dc9b:certus/terminal.js:generic-api-key:3`
  - `4e160573db6a704f3ff4c690953d433e83497a5e:certus/terminal.js:generic-api-key:3`
  - `a4f4dbb77a5008b91654ff1ff935435cdc82724a:certus/terminal.js:generic-api-key:3`
  - `52dd8a27c285a8fefadaf5d06fafabd33aca918e:certus/terminal.js:generic-api-key:3`
  - `4a662adb610a92691130f7f2165dc1ba25400a4e:terminal.js:generic-api-key:3`
  - `4f1fe954984295e87623d59341374e45e96980cd:certus/terminal.js:generic-api-key:3`
- One `generic-api-key` match is a public VAPID application-server key in `candidato/push.js`; the source passes it to `pushManager.subscribe({applicationServerKey: ...})`. It is public by protocol; no VAPID private key is present in that finding. Fingerprint:
  - `bd31a4aaaf755b80d17debae87cbb79ce3c74691:candidato/push.js:generic-api-key:4`

### Test/debug JWT findings (12 fingerprints)
- One finding is an explicitly named fake bearer string in `admin/testes-seguranca/index.html`; its payload is not a decodable JWT and the harness uses it to test rejection. Fingerprint:
  - `bd826c5ba0f69a190deadfe5da7392098afe4d90:admin/testes-seguranca/index.html:jwt:72`
- Eleven findings are hard-coded candidate-type tokens in obsolete `set-token*`, `dbg-perfil*`, `teste-save.html` and `_test_inscricao.html` utilities. The decoded, non-secret claim metadata is identical across them: `iat` 2026-07-17 and `exp` 2026-08-16; both predate this review. They are classified as expired historical test/debug credentials, **not** as false positives. Since they are expired, no currently valid token remained to revoke; no signing secret/private key was found in the portal repository, so no key rotation was indicated by these fingerprints. The token strings and identity claims are intentionally omitted. Exact fingerprints:
  - `038a37d264b6487b309f0a4874ba998f348fe7ae:set-token.html:jwt:4`
  - `19ea2d3842da6736754ade3b2a77378aa24f5b27:set-token2.html:jwt:4`
  - `9d7d2d3be376b9ef375b61baaf0fbcb8d44b7272:dbg-perfil3.html:jwt:4`
  - `19288c852d65df81509ce2309b9779e59ea9c172:dbg-perfil2.html:jwt:4`
  - `77fc7a930d4a9987ec707529a82cfbd8a0e57c1d:set-token4.html:jwt:4`
  - `6fa3b6bcbb59f9a314020865a57fafb6f92e6665:set-token3.html:jwt:4`
  - `3114b31780212ecaa14b69198e881b8463faf4ef:set-token-dbg.html:jwt:4`
  - `6f7fb1904e8d04dfb26ebd15dd58ac33a9b379f7:teste-save.html:jwt:19`
  - `ce52a53ffb055d0a6e5b5bb77fb9ec9e639d9c70:set-token2.html:jwt:4`
  - `e95c87aeffc267fb081cdaa87ee6e5969c432829:_test_inscricao.html:jwt:6`
  - `fb9288044e92609a696098239f377fd9cf3001e7:set-token.html:jwt:6`

No live credential was identified in these 21 findings. The current fingerprints are added individually to `.gitleaksignore`; this is a narrow acknowledgement of the verified false positives and already-expired historical tokens, not a rule-wide or path-wide suppression. The scanner, pinned version, full-history scope, and fail-on-new-fingerprint behavior remain unchanged.

## Provenance and token-verification evidence — 2026-12-07

The current run scans all reachable refs (`fetch-depth: 0`, `--log-opts=--all`), not only the PR diff. Comparing each fingerprint's finding commit to base `50450811afe34d02647579d9eb2ace29c60c91b1` and PR head `56d37574b724ecb7ffadb8214f8a22ba8da4fc6d` found 18 findings in base history, three in other fetched/diverged refs, and none introduced by PR #257. The three other-ref fingerprints are `037b83a86913f293147d51501f2691a53874dc9b:certus/terminal.js:generic-api-key:3`, `4e160573db6a704f3ff4c690953d433e83497a5e:certus/terminal.js:generic-api-key:3`, and `52dd8a27c285a8fefadaf5d06fafabd33aca918e:certus/terminal.js:generic-api-key:3`.

The 11 historical JWT findings are **one identical HS256 candidate bearer token copied in 11 historical revisions**, not 11 distinct credentials. Its claims are dated 2026-07-17 through expiration 2026-08-16. In the same repository's `recrutamento-api/src/server.js`, the candidate authentication middleware `authCandidatoOrAdmin` calls `jwt.verify(token, process.env.JWT_SECRET)` (at the current reviewed revision, around line 2698); `jsonwebtoken` enforces `exp` by default when `ignoreExpiration` is not set. The source also issues candidate tokens with a 30-day expiry. Therefore this is a historical real bearer token, not a false positive, but it is expired and the checked verifier rejects it; no live token remains to revoke and no JWT signing secret is among these findings. We did not rotate the shared signing secret, which would invalidate unrelated users' active sessions without security benefit after enforced expiry. Its 11 exact fingerprints remain individually recorded as expired historical findings; raw token and identity claims remain omitted.

Fingerprint-specific ignore entries are retained only with this evidence: ten proven non-secret false positives and the 11 expired historical occurrences whose expiry enforcement was verified in the repository. The pinned full-history scanner remains active and will fail for any new fingerprint.
