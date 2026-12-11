# Merchant sign-in and read-only shared catalog

This slice connects the portal to Core's existing merchant authentication and
shared catalog authoring read. Core remains the single catalog authority for
the customer app and WhatsApp. This is not a customer publication preview.

## Acceptance

- A synthetic merchant can sign in with existing Core credentials and see the
  catalog for an authorized merchant; wrong credentials display an error.
- Core bearer tokens, passwords and trusted-device tokens never enter browser
  storage, session responses or logs. A random HttpOnly/SameSite cookie identifies
  a server-side session. Password fields allow paste/autofill.
- Every catalog request revalidates the Core session and signed memberships.
  Foreign merchants and accounts without catalog permission are denied.
- Titles, categories, status, base currency/price, maintained scope prices,
  quantity rules, composition choices and technical identities come from Core.
  There is no independent catalog copy or localStorage fallback in Core mode.
- Refresh, failed reads, expired sessions and account changes cannot retain
  another account's displayed catalog. Sign-out revokes the local cookie ID.
- All roles have a read-only UI. No edit, archive, import, availability toggle,
  publication, order-management or messaging action is exposed or forwarded.

## Local setup

Use Node 22.15 or later with the committed lockfile (`npm ci`). The test command
enables Node's TypeScript stripping explicitly. No package upgrades are required.

Start a separate Core **CatalogAuthoringSandbox** instance using its own reviewed
launcher on a free loopback port. Use a new owned synthetic database. Do not
reset/reseed an existing testing instance. Then run:

```sh
python3 scripts/local-core-preview.py --sandbox-state /path/to/owned/Core/artifacts/catalog-m2-sandbox/active.json --port 47210
```

The preview launcher verifies synthetic ownership and disabled providers, strips
ambient integration credentials, and binds the portal to `127.0.0.1`. It sets
server-only `BEREKA_PORTAL_MODE=core`, `BEREKA_CORE_BASE_URL` and
`BEREKA_CORE_SANDBOX_INSTANCE`. Neither configuration nor credentials use
`NEXT_PUBLIC_` variables. Never commit generated account/config/state files.

Open `http://127.0.0.1:47210/` using that exact host. Sign in with a generated
sandbox account from its private `accounts.json`. The default Core mode fails
closed when configuration is missing. For the original disconnected prototype
only, opt in with `BEREKA_PORTAL_MODE=practice npm run dev`; its data is still
browser-local and must not be mistaken for shared catalog data.

Only explicit `127.0.0.1` HTTP targets with a pinned synthetic instance are
accepted. Before every upstream request, the gateway verifies `/health/sandbox`:
matching instance ID, `syntheticOnly=true`, outbound HTTP blocked, catalog
publishing paused and business background workers disabled. Redirects are
rejected and timeouts are bounded. There is deliberately no live-environment
switch in this slice. Deployment, real SMS, live backfill and publishing remain
paused; later milestones and the WhatsApp bot/runtime remain outside scope.

## Session and request boundaries

The server forwards only `POST /v1/merchant/authenticate`,
`GET /v1/merchant/session` and `GET /v1/merchant/{merchantId}/catalog`.
The browser gateway is `/api/merchant/{session,login,logout,catalog}`;
unsupported methods/paths fail. The paid photo-import API is blocked in Core
mode even when called directly. Reads and errors are `no-store`.

CSRF protection uses a cryptographically random double-submit token, an HttpOnly
cookie and an exact browser-visible Origin/Host match; forwarded hosts are not
trusted. Next may normalize the internal request URL to localhost, so the
visible Host is checked. SameSite cookies add another boundary. HTTP is allowed
only for this loopback preview. Cookies get Secure on HTTPS, but this slice does
not provide production TLS or distributed session storage.

Opaque sessions have a fixed 30-minute lifetime, are bounded to 1,000 per
process, and are revoked on sign-out. The server keeps state in memory; restarting
the portal requires sign-in again. State, not gateway functions, is shared
across Next route modules/HMR. Core session revocation and permission changes
are checked on reads. Signing into Core again may invalidate its older token.
The CSRF seed lasts a day so a locally expired session can sign in again without
first reloading. Tabs revalidate when returning to the foreground/history.

The OTP challenge UI is wired but no real SMS is authorized or enabled. The
synthetic M2 accounts do not require OTP; that path has simulated coverage only.
Accounts requiring PIN reset are refused with an administrator handoff; this
slice adds no recovery, PIN changes or trusted-device enrollment.

## Verification and recovery

```sh
npm test
npm run lint
npm run build
node scripts/check-core-integration.mjs http://127.0.0.1:47210 /path/to/owned/sandbox/accounts.json
```

The HTTP runner verifies the sandbox before using only its generated accounts.
It exercises manager/viewer/location/foreign/no-catalog access, exact synthetic
coffee values, reload, sign-out, revoked-cookie replay and blocked write/import
routes. It does not call catalog writes or publish anything. Authentication
itself updates synthetic session/audit records in the owned database.

On a connection/configuration failure, verify the pinned instance using Core's
own `sandbox.py status`; do not point the portal at cloud dev or production.
Restart only this preview after changing server configuration. Stop it with
Ctrl+C; dispose only the separately owned Core instance with its launcher.
No global Docker cleanup or unrelated server restart is needed.

Local tests are distinct from remote CI and deployed acceptance. This repository
has no GitHub Actions workflows at source review time; hosting/deployment target
and live TLS/session-store operations are not established or authorized here.

Local verification on 2026-12-11: production build and lint passed; 32 unit
tests and 61 actual portal/Core HTTP checks passed. Browser sign-in, reload,
search, maintained prices, sign-out and sign-in again passed at 1280×720.
The fresh synthetic coffee is USD 3.00; additional maintained values are
ZAR 45.00 and app location overrides USD 4.50/5.25. No source merge or deployment
is part of these results. OTP and expiry have simulated coverage only.
