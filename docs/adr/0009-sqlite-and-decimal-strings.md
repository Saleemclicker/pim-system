# 0009. SQLite as a single file; prices as decimal strings

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
The project must run on a developer laptop or a judge's machine with a few commands, without a database server. The catalog is small. WooCommerce itself represents prices as strings ("19.99"), and floating point numbers introduce rounding errors when prices are computed or compared.

## Decision
Prisma with SQLite (`packages/db/prisma/schema.prisma`). The file is set by `DATABASE_URL` (default `file:./pim.db`, resolved against `packages/db/prisma` by `resolveDatabaseUrl` in `packages/db/src/client.ts`). Schema changes are applied with `npm run db:push`. Prices (`regularPrice`, `salePrice`) are stored and passed as strings of the `Money` type (`packages/core/src/types.ts`), the way WooCommerce does, and are normalised to two decimals on import.

## Consequences
- Zero setup beyond `npm run db:push`; tests and e2e use their own files (ADR 0011).
- One writer at a time and no horizontal scaling. Moving to PostgreSQL or MySQL means changing the Prisma provider.
- No arithmetic on prices in the database; sorting prices as text would be wrong, so they are converted to numbers where needed (for example the price range in the product list).
- The `.db` file contains all data and must never be committed or zipped.
