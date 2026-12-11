<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Merchant Core integration

- The merchant app is a window onto Bereka Core, not an independent business
  system. Core governs all menus, sections, items, composition, prices,
  availability, orders, reporting/dashboard data, offers and promotions.
  Team registration and permission management belong to the Bereka Modern
  backend. Merchant operations must use Core's authorized contracts, validation
  and audit trail. Do not add sidecar applications, business databases, local
  identity/team registries, discount/pricing engines or direct provider flows.
- The app may render data, collect input and maintain transient UI state.
  Business changes succeed only when Core accepts them. Missing Core contracts
  are backend gaps; leave the corresponding action unavailable rather than
  simulating success. The in-app server adapter is credential transport only,
  not another backend or separately deployed service.
- Default mode is the local Core read-only integration. An explicit
  `BEREKA_PORTAL_MODE=practice` currently exposes historical synthetic prototype
  code for inspection. That is not the target operational architecture. Do not
  extend its local business store; retire/quarantine these paths as integrations
  replace them. Fixtures may remain isolated in tests, never as a live fallback.
- Read [the owning runbook](doc/core-catalog.md) before changing authentication,
  sessions, catalog reads or local tests. Core is the shared catalog authority.
- Bereka Modern cloud dev is the required shared integration/acceptance target;
  isolated local Core remains the test environment for automated/destructive
  scenarios. Explicit local/cloud-dev modes now exist; cloud dev requires the
  exact approved HTTPS origin and deployed auth/session/catalog/no-OTP-delivery
  contracts before credentials can be sent. Current deployed readiness is
  incomplete. Do not bypass these guards, deploy accumulated changes or enable
  side effects to make the connection appear ready.
- Keep bearer tokens on the server. Do not add a generic proxy or catalog
  mutation, import, publishing or provider access to the read-only gateway.
- Deployment, real SMS, live backfill, catalog publishing and later rollout work
  are separate authorization boundaries. No bot/runtime access is implied.
- Workspace agents reuse the sibling `bereka_planning` shared workflow:
  `doc/implementation/memory/README.md` (FACTS, DECISIONS, PROGRESS, LESSONS),
  `doc/implementation/OPERATIONS.md`, `doc/implementation/Agent_Verification.md`
  and `scripts/check_agent_workflow.py`. Use the `vendor` metrics key and
  explicitly register isolated worktrees. Do not duplicate private memory here.
- Verify with `npm test`, `npm run lint`, `npm run build` and, against a separate
  synthetic sandbox only, `scripts/check-core-integration.mjs`.
