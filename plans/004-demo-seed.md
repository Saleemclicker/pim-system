# Plan 004: Make `npm run db:seed` load a demo catalog (shared with the E2E seeder) and push it to WooCommerce

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat 4847a74..HEAD -- package.json packages/db/package.json packages/woo/src/index.ts apps/e2e/support/catalog.ts scripts/`
> None of these are touched by plans 001–003. Any change is drift: compare with the excerpts and STOP on mismatch.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW–MED (refactors the E2E seeder; the E2E suite is the safety net)
- **Depends on**: plans/002-variation-attribute-consistency.md (the demo variable products must pass the new "variation options" completeness check). Also run it after 001 and 003, which change `saveProduct` validation and the sync.
- **Category**: dx / direction (demo reliability)
- **Planned at**: commit `4847a74`, 2026-11-30

## Why this matters

`npm run db:seed` is broken: both the root and `packages/db` scripts run `tsx prisma/seed.ts`, and that file does not exist. Hackathon judges need a one-command way to get a realistic catalog into the PIM *and* into WooCommerce. Without it, the demo depends on clicking everything together by hand.

A good, idempotent seeder already exists, but only for E2E tests: `apps/e2e/support/catalog.ts`. This plan:
1. moves that seeding logic into a reusable, data-driven module in `@pim/woo`;
2. keeps the E2E catalog byte-for-byte the same data, so screenshots and storefront tests stay green;
3. adds a nicer demo catalog;
4. wires `npm run db:seed`.

The seeder must be:
- **idempotent**, because it is re-run and DB resets are impossible;
- **resilient when WooCommerce is down**: it still seeds the PIM and then reports the sync failure clearly, without crashing.

It also removes the deprecated `package.json#prisma` block, which Prisma 7 drops.

## Current state

- Root `package.json` scripts include `"db:seed": "npm run db:seed -w @pim/db"`. The root `package.json` has `"type": "module"`.
- `packages/db/package.json`:
  ```json
  "prisma": { "schema": "prisma/schema.prisma", "seed": "tsx prisma/seed.ts" },
  "scripts": {
    "typecheck": "tsc -p tsconfig.json",
    "generate": "dotenv -e ../../.env -- prisma generate",
    "db:push": "dotenv -e ../../.env -- prisma db push",
    "db:reset": "dotenv -e ../../.env -- prisma db push --force-reset",
    "db:seed": "dotenv -e ../../.env -- tsx prisma/seed.ts"
  },
  ```
  `packages/db/prisma/seed.ts` does not exist. `prisma/schema.prisma` is Prisma's default schema location when the CLI runs from `packages/db`, so the `"schema"` entry is redundant.
- `apps/e2e/support/catalog.ts` exports `IMG` and `seedAndSyncE2ECatalog(ctx: SyncContext)`. It upserts the following data, which must be preserved exactly:
  - custom field def `brand`/`Brand`;
  - categories: `E2E Apparel` (`e2e-apparel`), then `E2E T-Shirts` (`e2e-t-shirts`, parent apparel), then `E2E Kitchen` (`e2e-kitchen`);
  - attributes: `E2E Color` (slug `e2ecolor`, terms Red, Blue) and `E2E Size` (slug `e2esize`, terms S, M). Term slugs are `t.toLowerCase()`.
  - product `E2E-MUG`: simple, publish, "E2E Mug", description "A stoneware mug managed by the PIM.", shortDescription "Stoneware mug", regularPrice "12.50", manageStock true, stockQuantity "25", image `IMG.mug` (alt "E2E Mug"), category kitchen, customFields `{ brand: "Acme" }`.
  - product `E2E-TEE`: variable, publish, "E2E Tee", description "A cotton tee with colour and size variations.", shortDescription "Cotton tee", image `IMG.tee` (alt "E2E Tee"), category t-shirts. Attributes: color (all terms, usedForVariations) and size (all terms, usedForVariations). Variations: color outer loop × size inner loop, SKU `` `E2E-TEE-${c.slug.toUpperCase()}-${s.slug.toUpperCase()}` ``, regularPrice `"20.00"` for red, otherwise `"22.00"`. Existing variations are matched by sorted term ids, so their ids are kept.
  - product `E2E-SET`: grouped, publish, "E2E Gift Set", description "Mug and tee, better together.", image `IMG.set` (alt "Gift set"), category apparel, childIds [mug, tee].
  - It then calls `syncProduct` for mug, tee and set in that order and returns `{ ids: { mug, tee, set }, results: { mug, tee, set } }`.
  - Helpers: `categoryBySlug` (find by slug, then `saveCategory`), `attributeBySlug` (find by slug, then `saveAttribute` with terms), and `productBySku` (find by sku, then `saveProduct(prisma, id, { ...productInput.parse(raw), ...extra })`).
- Callers (do NOT edit them): `apps/e2e/woo/storefront.spec.ts:13` and `apps/e2e/pim/visual.spec.ts:15` call `seedAndSyncE2ECatalog({ prisma, woo: wooClientFromEnv() })` and use `ids.mug|tee|set` and `results.*`.
- `@pim/woo` (`packages/woo/src/index.ts`) re-exports `./client`, `./mappers`, `./sync` and `./import`. It depends on `@pim/core` and `@pim/db`, and is type-checked with `include: ["src", "prisma"]`. `@pim/db` cannot import `@pim/woo` (that would be a cycle), so the seeding module must live in `@pim/woo`.
- `syncProduct(ctx, id)` never throws. It returns `{ ok, wooId, error }`. When WooCommerce is unreachable, `error` starts with "Cannot reach WooCommerce".
- `wooClientFromEnv(env, extra)` throws if `WOO_URL`, `WOO_CONSUMER_KEY` or `WOO_CONSUMER_SECRET` is missing or empty. `extra` accepts `{ timeoutMs }`.
- `createPrisma()` from `@pim/db` resolves relative SQLite URLs against `packages/db/prisma`.
- Env-loading pattern where already-set variables must win (copy it from `apps/web/next.config.ts`):
  ```ts
  if (existsSync(rootEnv)) {
    const preset = { ...process.env };
    process.loadEnvFile(rootEnv);
    Object.assign(process.env, preset);
  }
  ```
- Script pattern: `scripts/inspect-db.ts` is a top-level-await TS script run with `npx tsx scripts/<file>.ts`. `tsx` is installed at the root.
- `slugify` and `cartesian` are exported from `@pim/core`.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Install | `npm install` | exit 0 |
| Env | `cp "/c/Users/shaik/Downloads/pim system/.env" ./.env` | exit 0 (never print or commit it) |
| DB + Prisma client | `npm run db:push` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0 |
| Unit tests | `npm test` | all pass |
| Seed | `npm run db:seed` | exit 0, summary printed |
| E2E (WooCommerce on :8088, port 3100, one run at a time) | `npm run e2e` | all pass (woo 4 + pim 17) |

Environment: Windows + Git Bash; the worktree starts without `node_modules`/`.env`. The seed writes to the worktree's own `packages/db/prisma/pim.db` (created by `db:push`), not the main checkout's DB. Never run a DB reset.

## Scope

**In scope**:
- `packages/woo/src/catalog-seed.ts` (create)
- `packages/woo/src/demo-catalog.ts` (create)
- `packages/woo/src/catalog-seed.test.ts` (create; pure-logic unit tests only)
- `packages/woo/src/index.ts` (add exports)
- `apps/e2e/support/catalog.ts` (becomes a thin wrapper)
- `scripts/seed.ts` (create)
- root `package.json` (the `db:seed` script only)
- `packages/db/package.json` (remove the `prisma` block and the `db:seed` script)
- `plans/README.md` (status row)

**Out of scope**:
- `apps/e2e/**/*.spec.ts`, screenshots, `playwright.config.ts`.
- `packages/db/src/**`, `packages/woo/src/sync.ts`. Use the existing functions as they are.
- README/docs (plan 005).
- `db:reset` script: leave it, but never run it.

## Git workflow

Branch `advisor/004-demo-seed`. Commit per step with one-line imperative messages. Do not push.

## Steps

### Step 0: Prepare the worktree

Run `npm install`, copy `.env`, `npm run db:push`, `npm run typecheck`, `npm test`.

**Verify**: all exit 0; `git check-ignore .env` prints `.env`.

### Step 1: Generic, data-driven seeder in `@pim/woo`

Create `packages/woo/src/catalog-seed.ts`:
```ts
import { cartesian, productInput, slugify } from "@pim/core";
import { saveAttribute, saveCategory, saveProduct, setVariations, type PrismaClient } from "@pim/db";
import { syncProduct, type SyncContext, type SyncResult } from "./sync";

export interface CatalogSpec {
  customFields: { key: string; label: string }[];
  /** Parents must be listed before their children. */
  categories: { key: string; name: string; slug: string; parent?: string }[];
  attributes: { key: string; name: string; slug: string; terms: string[] }[];
  /** Listed in push order: grouped products after their children. */
  products: CatalogProductSpec[];
}

export interface CatalogProductSpec {
  key: string;
  /** Raw productInput fields (validated with productInput), without categoryIds. */
  fields: Record<string, unknown> & { sku: string; type: "simple" | "variable" | "grouped" };
  categories?: string[];
  customFields?: Record<string, string>;
  /** Variable products: attribute keys used for variations (all terms selected), in SKU order. */
  variationAttributes?: string[];
  /** Variable products: regular price of a variation, given its term slugs in variationAttributes order. */
  variationPrice?: (termSlugs: string[]) => string;
  /** Grouped products: keys of the linked products. */
  children?: string[];
}
```
Implement `export async function seedCatalog(prisma: PrismaClient, spec: CatalogSpec): Promise<{ ids: Record<string, string> }>`. It must be idempotent and keyed by slug/sku, exactly like the current E2E helpers. In order:
1. Upsert each custom field def: `prisma.customFieldDef.upsert({ where: { key }, create: { key, label }, update: {} })`.
2. Categories: find by slug, then `saveCategory(prisma, existing?.id ?? null, { name, slug, description: "", parentId })`. Resolve `parent` from already-created keys and throw `Error("Unknown parent category <key>")` if it is missing.
3. Attributes: find by slug, then `saveAttribute(prisma, existing?.id ?? null, { name, slug, terms: terms.map((t) => ({ name: t, slug: slugify(t) })) })`. Keep the returned attribute (with `terms` ordered by position) in a map by key.
4. Products, in spec order: find by sku, then `saveProduct(prisma, existing?.id ?? null, { ...productInput.parse({ ...fields, categoryIds }), ...extra })`, where `extra` is built as follows:
   - `customFields` if given;
   - for variable products, `attributes: variationAttributes.map((k) => ({ attributeId: attr.id, termIds: attr.terms.map((t) => t.id), usedForVariations: true }))`;
   - for grouped products, `childIds` resolved from `children` keys. Throw if a key is unknown.
5. For variable products, after `saveProduct`:
   - load existing variations (`prisma.variation.findMany({ where: { productId }, include: { options: true } })`) and build `byKey` from sorted `termId`s joined by `&`, exactly as the E2E seeder does;
   - call `setVariations` with one write per combination from `cartesian(variationAttributes.map((k) => attrs[k].terms))`;
   - each write is `{ id: byKey.get(sortedKey) ?? null, sku: `${fields.sku}-${combo.map((t) => t.slug.toUpperCase()).join("-")}`, regularPrice: variationPrice?.(combo.map((t) => t.slug)) ?? null, termIds: combo.map((t) => t.id) }`.
6. Return `{ ids }`, keyed by product key.

Also implement:
```ts
/** Pushes the seeded products in spec order. Never throws (syncProduct records errors on the product). */
export async function syncSeededCatalog(ctx: SyncContext, spec: CatalogSpec, seeded: { ids: Record<string, string> }): Promise<Record<string, SyncResult>>
```
It loops over `spec.products` in order and calls `syncProduct(ctx, seeded.ids[p.key]!)`.

Export both from `packages/woo/src/index.ts`: `export * from "./catalog-seed";` and `export * from "./demo-catalog";` (after Step 3).

Equivalence checks:
- E2E term slugs (`red`, `blue`, `s`, `m`) are the same under `slugify` as under `toLowerCase()`.
- E2E variation SKUs (`E2E-TEE-RED-S` …) are produced by the color-then-size order.

Create `packages/woo/src/catalog-seed.test.ts` covering the pure parts: `slugify("Red") === "red"` and `slugify("S") === "s"`, and the SKU/price shape of the combinations. If you factor the combination building into a small exported pure helper (e.g. `variationWrites(...)`), test that.

**Verify**: `npm run typecheck` exits 0; `npm test` passes.

### Step 2: Turn the E2E seeder into a thin wrapper

Rewrite `apps/e2e/support/catalog.ts`:
- keep `export const IMG = { ... }` unchanged;
- add `export const E2E_CATALOG: CatalogSpec = { ... }` containing exactly the data listed in "Current state", with `variationPrice: ([color]) => (color === "red" ? "20.00" : "22.00")`;
- keep the exported signature and return shape:
```ts
export async function seedAndSyncE2ECatalog(ctx: SyncContext) {
  const seeded = await seedCatalog(ctx.prisma, E2E_CATALOG);
  const results = await syncSeededCatalog(ctx, E2E_CATALOG, seeded);
  return {
    ids: { mug: seeded.ids.mug!, tee: seeded.ids.tee!, set: seeded.ids.set! },
    results: { mug: results.mug!, tee: results.tee!, set: results.set! },
  };
}
```
Product keys must be `mug`, `tee` and `set`. Import `seedCatalog`, `syncSeededCatalog` and `type CatalogSpec` from `@pim/woo`.

**Verify**: `npm run typecheck` exits 0. This includes `@pim/e2e`, which type-checks the specs that call the wrapper.

### Step 3: The demo catalog

Create `packages/woo/src/demo-catalog.ts` exporting `DEMO_CATALOG: CatalogSpec`. Use `DEMO-` SKUs and `demo-` / `demo` slugs so it never collides with real or E2E data:
- custom fields: `brand`/Brand, `material`/Material.
- categories:
  - `apparel` Apparel (`demo-apparel`);
  - `tshirts` T-Shirts (`demo-t-shirts`, parent apparel);
  - `hoodies` Hoodies (`demo-hoodies`, parent apparel);
  - `home` Home & Kitchen (`demo-home-kitchen`).
- attributes (slugs ≤ 28 chars, no hyphen, like the E2E ones):
  - `color` Color (`democolor`: Black, White, Navy);
  - `size` Size (`demosize`: S, M, L).
- products, in this order:
  1. `mug`: simple, publish, `DEMO-MUG` "Stoneware Mug", description and shortDescription, regularPrice "14.00", manageStock true, stockQuantity "40", one image, category home, customFields brand "Northwind", material "Stoneware".
  2. `tee`: variable, publish, `DEMO-TEE` "Classic Tee", description, one image, category tshirts, variationAttributes `["color","size"]` (9 variations), price "24.00" except white "22.00", customFields brand "Northwind", material "Cotton".
  3. `hoodie`: variable, publish, `DEMO-HOODIE` "Zip Hoodie", description, one image, category hoodies, variationAttributes `["size"]` (3 variations), price "49.00".
  4. `tote`: simple, **draft**, `DEMO-TOTE` "Canvas Tote", regularPrice "18.00", category home, **no description and no image**. This is intentionally incomplete, so the demo shows completeness < 100% (drafts still sync).
  5. `bundle`: grouped, publish, `DEMO-BUNDLE` "Starter Bundle", description, one image, category apparel, children `["mug","tee"]`.
- images: `https://placehold.co/800x800/<hex>/ffffff.png?text=<Name>` (the same host the E2E tests already sideload successfully).

All published products must be 100% complete by `completeness()` from `@pim/core`. In `catalog-seed.test.ts`, add a unit test that builds no DB but checks basic spec invariants: every category parent key exists earlier in the list, every child key exists earlier, and every attribute slug is ≤ 28 characters.

**Verify**: `npm run typecheck` exits 0; `npm test` passes.

### Step 4: The `db:seed` command

Create `scripts/seed.ts` (top-level await, like `scripts/inspect-db.ts`):
1. Load the root `.env` with the "preset wins" pattern from `apps/web/next.config.ts`. Resolve the path with `resolve(import.meta.dirname, "..", ".env")`.
2. `const prisma = createPrisma();` from `@pim/db`. Wrap everything below in `try { ... } finally { await prisma.$disconnect(); }`.
3. `const seeded = await seedCatalog(prisma, DEMO_CATALOG);`. If this throws, print `Seeding the PIM failed: <message>` and set `process.exitCode = 1`.
4. Print counts. Product count is `prisma.product.count({ where: { sku: { startsWith: "DEMO-" } } })` and variation count is the same filter on `variation`. Format: `PIM: demo catalog ready (5 products, 12 variations).`
5. If `process.argv.includes("--no-sync")`, print `Skipped WooCommerce push (--no-sync).` and stop.
6. `let woo; try { woo = wooClientFromEnv(process.env, { timeoutMs: 10_000 }); } catch (e) { ... }`. In the catch, print `WooCommerce is not configured (<message>). The PIM is seeded; set WOO_URL / WOO_CONSUMER_KEY / WOO_CONSUMER_SECRET in .env and use Sync → Push all.` and stop with exit code 0.
7. `const results = await syncSeededCatalog({ prisma, woo }, DEMO_CATALOG, seeded);` and print one line per product: `  OK      DEMO-MUG -> WooCommerce #123` or `  FAILED  DEMO-TOTE: <error>`.
8. If any result failed, print: `Some products were not pushed. Is WooCommerce running (npm run woo:up)? They are saved in the PIM with sync status "error" — use Retry on the product page or Sync → Push all.` The exit code stays 0, because the PIM seed succeeded.

Never print environment values.

Root `package.json`: set `"db:seed": "tsx scripts/seed.ts"`.

`packages/db/package.json`: delete the whole `"prisma": {...}` line and the `"db:seed"` script. Keep `db:push`, `db:reset`, `generate` and `typecheck`.

**Verify**:
- `npm run db:push` still exits 0, with no "package.json#prisma is deprecated" warning in the output.
- `npm run typecheck` exits 0.

### Step 5: Prove idempotency and offline resilience

Run these in order:
1. `npm run db:seed`, with WooCommerce up. Expect `PIM: demo catalog ready (5 products, 12 variations).` and 5 `OK` lines.
2. `npm run db:seed` again. Expect the same counts, 5 `OK` lines, and no duplicate products. Each OK line must show the same WooCommerce ids as in run 1.
3. `WOO_URL=http://127.0.0.1:9 npm run db:seed` (an unreachable port). Expect exit 0, the same counts, `FAILED` lines containing "Cannot reach WooCommerce", and the hint message. It must finish within ~1 minute.
4. `WOO_CONSUMER_KEY= npm run db:seed`. Expect exit 0 and the "WooCommerce is not configured" message.
5. `npm run db:seed -- --no-sync`. Expect exit 0 and "Skipped WooCommerce push".
6. `npm run db:seed` once more with WooCommerce up, so the worktree DB ends in a synced state.

Paste the outputs of runs 1–3 in your report. They are safe to share: they contain only SKUs and WooCommerce ids.

### Step 6: E2E regression

**Verify**: `npm run e2e` → all pass (woo 4 + pim 17), with no screenshot changes (`git status` shows no `.png` modified).

## Test plan

- Unit: `catalog-seed.test.ts` (slug equivalence, variation SKU/price shape, demo spec invariants).
- Behavioural: the six seed runs in Step 5 (idempotent; Woo down; Woo unconfigured; `--no-sync`).
- Regression: the full E2E suite. Its `woo` project and visual baselines depend on the refactored E2E seeder producing identical data.

## Done criteria

- [ ] `npm run typecheck` exits 0
- [ ] `npm test` exits 0
- [ ] `npm run db:seed` exits 0 twice in a row with identical counts and WooCommerce ids
- [ ] `WOO_URL=http://127.0.0.1:9 npm run db:seed` exits 0 and prints FAILED lines plus the hint
- [ ] `npm run e2e` exits 0, with no `.png` changed
- [ ] `grep -n '"prisma"' packages/db/package.json` returns no `"prisma": {` block (the dependency entries `"prisma": "^6..."` remain)
- [ ] `test -f packages/db/prisma/seed.ts` is false, and `grep -n "seed.ts" package.json packages/db/package.json` shows only the root `tsx scripts/seed.ts`
- [ ] Only in-scope files changed; `.env` and `*.db` are untracked

## STOP conditions

Stop and report back if:
- Any E2E storefront or visual test fails after Step 2. Do not "fix" the specs or screenshots. The wrapper must produce identical data; report the diff.
- `slugify` of any E2E term differs from `toLowerCase()`.
- A demo published product fails the completeness gate (a `FAILED … Not pushed: published products must be complete` line). Fix the demo data, not the gate. If it is caused by the "variation options" check, report it.
- Removing the `prisma` block makes `npm run db:push` or the integration/E2E global setups fail to find the schema.
- Run 3 in Step 5 hangs longer than 2 minutes.

## Maintenance notes

- Re-running `db:seed` overwrites manual edits to `DEMO-*` products, `demo*` categories and attributes, by design. Document this in the README (plan 005).
- `saveAttribute` replaces an attribute's term list. That is safe because the demo owns the `democolor`/`demosize` slugs; never point the demo at shared attribute slugs.
- If the E2E catalog changes, update `E2E_CATALOG` and re-baseline screenshots deliberately in a separate change.
