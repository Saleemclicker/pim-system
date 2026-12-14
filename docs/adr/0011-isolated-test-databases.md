# 0011. Tests use isolated SQLite files and unique prefixes; databases are never reset

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
Integration and e2e tests need a real database and a real WooCommerce store (the local Docker one, shared by everyone on the machine). Resetting a database is destructive: pointed at the wrong file it would wipe real catalog data, and a reset of the shared store would affect other runs.

## Decision
- Integration tests run with `DATABASE_URL=file:./test.db` (`vitest.config.ts`, `scripts/int-global-setup.ts`). The setup runs `prisma db push` (non-destructive) on that file only.
- E2E runs with `file:./e2e.db` and its own Next.js server on port 3100 (`apps/e2e/playwright.config.ts`).
- Each run creates records with unique per-run prefixes, so runs do not collide and nothing needs deleting up front.
- No test or script resets a database. `packages/db` has a `db:reset` script for a human to use deliberately; it is never called by tests.
- Integration tests run one file at a time (`fileParallelism: false`).

## Consequences
- Test data accumulates in `test.db`, `e2e.db` and the WooCommerce store over time. Delete the `.db` files by hand if they grow.
- The real `pim.db` cannot be touched by the test suites.
- Only one e2e run at a time, because of the fixed port and shared store.
- Screenshot baselines for the e2e `visual` tests are committed under `apps/e2e/__screenshots__` and must be updated deliberately.
