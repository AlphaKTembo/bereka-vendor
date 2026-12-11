<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Merchant Core integration

- Default mode is the local Core read-only integration. An explicit
  `BEREKA_PORTAL_MODE=practice` retains the original standalone prototype.
- Read [the owning runbook](doc/core-catalog.md) before changing authentication,
  sessions, catalog reads or local tests. Core is the shared catalog authority.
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
