# Merchant app: Core authority and read-only integration

## Governing architecture

User-confirmed rule, 2026-12-11: the merchant app is a window onto Bereka.
All business authority resides in Bereka Core / the Bereka Modern backend.
There are no sidecar applications or independent merchant business backends.

| Area | Core / Modern backend owns | Merchant app provides |
|---|---|---|
| Menus and catalog | Menus, sections, items, composition, prices/currencies, availability, validation and publication state | Display of Core definitions; authorized catalog-management input submitted to Core |
| Orders | Order records, permitted transitions, fulfilment state and audit | Order visibility and permitted management actions through Core |
| Dashboard and insights | Reporting data and business definitions/calculations | Charts, formatting and navigation using Core data |
| Offers and promotions | Campaigns, eligibility, discount/pricing rules and enforcement | Core-provided information and only explicitly supported merchant actions |
| Team | Registration, membership, roles, permissions and account lifecycle in the Modern backend | Visibility permitted by Core; no app-local registration, invitations or role registry |
| Identity and access | Merchant authentication and authorization | Sign-in interface and secure credential/session transport |

Transient forms, navigation, presentation formatting and test fixtures may live
in the app. They never become an independent business source. Mutations must
use Core contracts and show success only after Core accepts them. An unavailable
Core contract is an integration gap, not a reason to invent local rules or fake
success. Direct provider/AI import, promotion, publishing or messaging services
must not become separate app-owned business paths.

The existing Next.js server adapter is part of this merchant app. Its current
role is allow-listed credential/session transport to Core; it is not a new
application, catalog engine or separately deployed business service. The local
synthetic test host runs Core itself with an isolated database; it is test
infrastructure, not another product/backend implementation.

## Current implementation versus the target

Only Core sign-in/session and read-only shared catalog item/category/price/
quantity/choice access are integrated in this slice. Menu/section presentation
and editing, order management, dashboard reporting, offers/promotions and team
views still need their Core-backed integrations. The broader merchant app is
not complete because this read-only slice passes its tests.

The historical practice screens (`src/lib/store.ts`, `mock-data.ts` and the
existing orders/insights/offers/team/menu pages) use synthetic/local state.
Their local invitations, role assumptions, price edits, sample metrics and
success messages are prototype behavior, not accepted business implementations.
Do not extend them or present them as connected capabilities. Retire/quarantine
their operational entry paths as the Core integrations replace them. An
isolated test fixture is permitted; a disconnected operational fallback is not.

This architecture clarification changes the target requirements and future
implementation rules. It does not itself authorize broader feature work or
resume writes, deployment, real SMS, live backfill, catalog publishing, later
milestones or restricted bot/runtime access.

## Integration environments

User requirement, 2026-12-11: integrate against the existing Bereka Modern
cloud-dev environment for shared merchant acceptance. Isolated local Core
tests remain useful for deterministic, expiry, retry and destructive scenarios;
they do not replace evidence against the deployed shared environment.

The merchant UI runs locally while its in-app adapter calls the approved
cloud-dev Core API over HTTPS. A new sidecar service is not needed. Merchant
UI hosting is a separate decision; the existing Modern admin portal remains
the backend administration surface, including team registration.

Connection support now has two server-only targets. `BEREKA_CORE_ENVIRONMENT`
defaults to `local`, retaining the pinned synthetic sandbox and all ownership/
provider checks. Explicit `cloud-dev` requires `BEREKA_CORE_BASE_URL` to be
exactly `https://core.bereka.dev` (normal HTTPS port only) with no sandbox instance
setting. Production, arbitrary hosts, credentials in URLs, paths, queries and
redirects are rejected. No browser CORS/connection policy is relaxed: the browser
still calls only this app, whose adapter talks to Core.

Cloud dev checks liveness and deployed OpenAPI anonymously before forwarding
credentials or bearer tokens. It requires authenticate, session, catalog read
and boolean `allowOtpDelivery` on the authentication request. The adapter always
sends `allowOtpDelivery:false`; Core must enforce this without bypassing OTP.
Unsupported contracts, TLS/network errors or response-size/deadline failures
keep sign-in closed. Cookies and opaque sessions are separated/bound by target,
so opening cloud dev does not clear or forward local sandbox credentials.

```sh
python3 scripts/cloud-dev-preview.py --port 47230
node --experimental-strip-types scripts/check-cloud-dev-readiness.mjs
```

The launcher strips ambient provider credentials and binds to loopback. Use a
separate checkout if keeping both local and cloud-dev Next previews running.
The anonymous check script cannot POST or send credentials. The UI reports
readiness and offers Check connection again; it exposes sign-in only when the
required deployed contracts are advertised. Core remains the data authority.

Before authenticated cloud-dev testing, compare the deployed API contracts and
schema with the reviewed source, establish an authorized synthetic test merchant
and Modern-backend-registered accounts, and verify provider/publication holds.
Authentication itself may issue OTP or update session/audit data; anonymous
health/OpenAPI checks are not permission to send SMS or exercise live accounts.
If required contracts/migrations are missing, record the gap and plan a pinned,
explicitly authorized dev release. Do not automatically deploy the accumulated
development branch or run backfill as a connection fix.

On 2026-12-11 cloud-dev health/auth/session discovery passed, but shared catalog
and no-OTP-delivery contracts were not advertised. Connection support is
implemented; authenticated cloud-dev acceptance remains pending a separately
authorized Core release/schema/fixture review. No credentials were sent and no
cloud state was changed. Existing local sandboxes remain unchanged. Deployment, real SMS, live
backfill, catalog publishing and later-milestone/bot-runtime holds still apply.

## Read-only slice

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
closed when configuration is missing. The historical disconnected prototype can
currently be inspected with `BEREKA_PORTAL_MODE=practice npm run dev`; its data
is browser-local. This retained source is an integration gap to retire/quarantine,
not an approved operational mode or second catalog/team/order system.

In local mode, only explicit `127.0.0.1` HTTP targets with a pinned synthetic instance are
accepted. Before every upstream request, the gateway verifies `/health/sandbox`:
matching instance ID, `syntheticOnly=true`, outbound HTTP blocked, catalog
publishing paused and business background workers disabled. Redirects are
rejected and timeouts are bounded. There is no production connection mode in
this slice. Cloud dev uses the separate contract gate above.
Deployment, real SMS, live backfill and publishing remain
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

The local OTP challenge UI is wired but no real SMS is authorized or enabled. The
synthetic M2 accounts do not require OTP; that path has simulated coverage only.
Accounts requiring PIN reset are refused with an administrator handoff; this
slice adds no recovery, PIN changes or trusted-device enrollment. Cloud-dev
requests suppress OTP delivery and must use approved accounts that can sign in
without issuing SMS; this does not grant an OTP bypass to store operators.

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

Cloud-dev source follow-up: 40 merchant unit tests passed, including exact
target/contract/no-delivery and environment-bound session checks. The 61 real
local portal/Core regressions still passed. Browser inspection verified actual
cloud-dev readiness and keyboard-accessible recheck, with no sign-in fields
exposed while contracts are missing. Core independently passed 15 HTTP/OpenAPI
and 19 disposable-database authentication tests. These are source/local and
anonymous deployed-readiness checks, not authenticated cloud acceptance.
