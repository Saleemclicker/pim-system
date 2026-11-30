# Plan 005: Write the README, architecture decision records and glossary

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: this plan documents the code *after* plans 001–004. Confirm they are merged:
> `grep -n "variationIssues" packages/core/src/variations.ts && grep -n "staleMetaKeys" packages/woo/src/sync.ts && grep -n "scripts/seed.ts" package.json && grep -n "customFieldValueError" packages/db/src/repo.ts`
> All four must print a match. If any prints nothing, STOP: a prerequisite plan is not merged.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW (documentation only)
- **Depends on**: plans 001, 002, 003, 004 (it documents their behaviour)
- **Category**: docs
- **Planned at**: commit `4847a74`, 2026-11-30

## Why this matters

This is a hackathon project judged on "analyse, design and implement a PIM that integrates with WooCommerce": catalog management, attribute handling and data synchronization. Today the repo has no README. `docs/` is empty. `packages/core/src/types.ts` says "See GLOSSARY.md", but that file does not exist. The design decisions that make the sync trustworthy (PIM as source of truth, completeness gate, SKU matching, trash-on-delete and others) exist only in the author's head. Judges and teammates cannot reproduce the setup, which needs a WooCommerce REST key printed exactly once, or understand why the system behaves as it does.

This plan writes those docs from the code as it is now.

## Current state

- No `README.md`, no `GLOSSARY.md`, and `docs/` is empty.
- Root `package.json` scripts (verify with `node -e "console.log(Object.keys(require('./package.json').scripts).join('\n'))"`):
  - `dev`, `build`, `typecheck`, `test`, `test:int`, `e2e`;
  - `db:push`, `db:seed`;
  - `woo:up` (`docker compose up -d`) and `woo:setup` (`docker compose --profile setup run --rm wpcli`).
- `.env.example` lists the variables: `DATABASE_URL`, `WOO_URL`, `WOO_CONSUMER_KEY`, `WOO_CONSUMER_SECRET`, `ADMIN_PASSWORD`, `SESSION_SECRET` (≥ 32 characters, enforced in `apps/web/src/lib/auth.ts`). Optional extras used in code are `INSECURE_COOKIES=1` (`apps/web/src/app/login/actions.ts`) and `E2E_NO_WEB` (`apps/e2e/playwright.config.ts`).
- `docker-compose.yml` runs MySQL 8 and WordPress on http://localhost:8088. `docker/setup-woo.sh` does the following:
  - installs WordPress (admin/admin) and WooCommerce;
  - sets pretty permalinks (`/%postname%/`);
  - creates a **Read/Write** REST key and prints `WOO_CONSUMER_KEY=…` / `WOO_CONSUMER_SECRET=…` **once**.
- Architecture (read these files to describe it accurately):
  - `packages/core`: domain types, zod schemas, completeness, variations, CSV, custom-field validation.
  - `packages/db`: Prisma + SQLite schema, repo functions, mapping, CSV import.
  - `packages/woo`: OAuth1 HMAC-SHA256 REST client (`oauth.ts`; Basic auth is refused over plain HTTP), mappers, sync, import, catalog seeding.
  - `apps/web`: Next.js 15 App Router UI with server actions; middleware JWT auth.
  - `apps/e2e`: Playwright projects `woo` and `pim`.
- Sync behaviour (`packages/woo/src/sync.ts`):
  - Sync statuses are `never | pending | synced | error`.
  - Pushes go categories (parents first), then attributes and terms, then products. Grouped products go after their children.
  - Products are matched on `wooId`, with a SKU fallback.
  - Variations are sent in one batch call.
  - Images are sideloaded once, and their media ids are cached.
  - Deleting a product trashes it in WooCommerce. Deleting a category or attribute force-deletes it remotely.
  - Every call is recorded in `SyncLog` (the `/sync` page).
  - Since plan 003, stale `pim_*` meta is blanked after a push.
- Completeness (`packages/core/src/completeness.ts`) uses these checks:
  - all products: name, sku, description, image, category;
  - simple products: price;
  - variable products: variation attribute, variations, variation prices, and **variation options** (added by plan 002);
  - grouped products: linked products.
  Only `publish` products must be 100% complete to be pushed.
- Plan 002 behaviour, to be recorded as an ADR:
  - variations that no longer match the product's variation attributes are **flagged**, never auto-deleted;
  - the product page lists them;
  - they fail the "variation options" check, which blocks pushing *published* products;
  - **Generate variations** reconciles them, keeping matching variations' SKU and prices;
  - removing a term from a global attribute marks the products using it `pending`.
  Read `variationIssues` in `packages/core/src/variations.ts` to describe the exact rules.
  As implemented and reviewed (commit `87f1c19`), the issue messages users see on the product page (block `data-testid="variation-issues"`) are each prefixed with the variation SKU and are exactly:
  - `<Attr> is not used for variations`
  - `<Attr> is no longer on the product`
  - `"<Term>" is not a selected <Attr> term`
  - `no <Attr> selected`
  - `more than one <Attr>`
  - `same options as <SKU>`
  The failing completeness check is named `variation options`, so a blocked push reads "Missing: … variation options".
  User-confirmed decisions (2026-11-30) to state in ADR 0012:
  - only *published* products are blocked; drafts and private products still push;
  - variations imported from WooCommerce as "Any <Attr>" are deliberately flagged as `no <Attr> selected`;
  - variations are never auto-deleted.
- Plan 003 behaviour: custom fields are pushed as `pim_<key>` meta. Clearing a value, or deleting the field definition, blanks the meta in WooCommerce (REST cannot delete by key). Importing ignores blank values.
- Plan 004 behaviour: `npm run db:seed` builds an idempotent `DEMO-*` catalog and pushes it. It works without WooCommerce (it seeds the PIM and reports the failures). `--no-sync` skips the push. Re-running it overwrites edits to demo records.
  As implemented and reviewed (commit `3f9e6fa`):
  - **Running it:**
    - command: `npm run db:seed` (root script `tsx scripts/seed.ts`);
    - options: `npm run db:seed -- --no-sync`;
    - exit code: 0 in every WooCommerce-down / not-configured case; 1 only if seeding the PIM itself fails.
  - **Output:**
    - success: `PIM: demo catalog ready (5 products, 12 variations).` followed by one `OK <SKU> -> WooCommerce #<id>` line per product;
    - WooCommerce unreachable: `FAILED <SKU>: Cannot reach WooCommerce: …` lines plus a hint to run `npm run woo:up` and then Retry or Sync → Push all;
    - WooCommerce not configured: a "WooCommerce is not configured … use Sync -> Push all" message.
  - **Demo content:**
    - categories: Apparel (T-Shirts, Hoodies) and Home & Kitchen, with slugs `demo-*`;
    - attributes: Color (Black/White/Navy, slug `democolor`) and Size (S/M/L, slug `demosize`);
    - custom fields: brand, material;
    - products: `DEMO-MUG` (simple), `DEMO-TEE` (variable 3×3), `DEMO-HOODIE` (variable, sizes), `DEMO-TOTE` (a deliberately incomplete **draft**, to show completeness < 100% and that drafts still sync) and `DEMO-BUNDLE` (grouped: mug + tee).
  - **Safety:** it only touches records with those slugs and SKUs and never deletes other data.
  - **Shared engine:** the seeding engine (`packages/woo/src/catalog-seed.ts`) is also used by the E2E catalog (`apps/e2e/support/catalog.ts`).
  - **Removed scripts:** `packages/db` no longer has a `db:seed` script or a `package.json#prisma` block; do not document either.
- CSV format: documented in the doc comment at the top of `packages/core/src/csv.ts`.
- Decided tradeoffs (each becomes an ADR):
  1. The PIM is the source of truth: a one-time (re-runnable) import from WooCommerce, then push-only. WooCommerce-side edits are overwritten.
  2. Only global attributes (WooCommerce `pa_*` taxonomies); local/custom product attributes are skipped on import.
  3. Auto-sync runs synchronously inside the server action on save, with no job queue. A failed push does not roll back the save: the product is marked `error` and has a Retry button.
  4. Images are public URLs only; WooCommerce sideloads them, and media ids are cached to avoid re-upload.
  5. SKU is required, unique and the business key; `wooId` is stored, with a SKU fallback lookup to avoid duplicates.
  6. Deleting in the PIM moves the product to the WooCommerce trash (recoverable).
  7. Published products must be 100% complete to be pushed (completeness gate).
  8. Single admin password; HS256 JWT session cookie; no multi-user.
  9. SQLite single file; prices stored as decimal strings.
  10. OAuth 1.0a (HMAC-SHA256) signing, because WooCommerce rejects Basic auth over plain HTTP.
  11. Tests use isolated SQLite files (`test.db`, `e2e.db`) and unique per-run prefixes; databases are never reset.
  12. Variation/attribute consistency: flag, gate, and reconcile via Generate (plan 002).
  13. Custom fields as `pim_*` meta; blank on clear (plan 003).

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Install | `npm install` | exit 0 |
| Typecheck (sanity; docs don't affect it) | `npm run typecheck` | exit 0 |
| List root scripts | `node -e "console.log(Object.keys(require('./package.json').scripts).join('\n'))"` | prints the script names |

Environment: Windows + Git Bash. You do **not** need `.env` for this plan. Do not copy it, and never paste values from it into any doc.

## Scope

**In scope** (create):
- `README.md` (repo root)
- `GLOSSARY.md` (repo root; `types.ts` already points to it)
- `docs/adr/README.md` (ADR index)
- `docs/adr/0001-…md` through `docs/adr/0013-…md` (one per decision above)
- `plans/README.md` (status row)

**Out of scope**: any code, config or `.env.example` change. If a doc statement would need a code change to be true, write what the code actually does and list the gap under "Known limitations".

## Git workflow

Branch `advisor/005-readme-adrs-glossary`. Commit per file group (README, glossary, ADRs). Do not push.

## Steps

### Step 0: Prepare

Run `npm install`, then the drift check above.

**Verify**: all four greps match.

### Step 1: README.md

Write `README.md` with these sections, in order:
1. **Title + one-paragraph pitch.** What the PIM does, mapped explicitly to the three criteria: catalog management, attribute handling, data synchronization with WooCommerce.
2. **Features.** Three subsections, one per criterion, each listing the concrete capabilities and where they are in the UI. The pages are Dashboard, Products (filters, bulk sync, completeness), Categories (tree), Attributes (global, terms), Custom fields, Sync (import / push all / log) and Import–Export (CSV).
3. **Quickstart (local demo).** Prerequisites are Node ≥ 20 and Docker. Numbered steps:
   1. `npm install`
   2. `cp .env.example .env`
   3. `npm run woo:up`, then wait for http://localhost:8088.
   4. `npm run woo:setup`, then copy the two printed `WOO_CONSUMER_*` lines into `.env`. Say clearly that they are printed only once and that re-running creates a new key.
   5. Set `ADMIN_PASSWORD` and `SESSION_SECRET` (≥ 32 random characters) in `.env`.
   6. `npm run db:push`
   7. `npm run db:seed` (optional demo catalog; mention `--no-sync` and that it works with WooCommerce down)
   8. `npm run dev`, then open http://localhost:3000 and log in.
   Include the WordPress admin login for the local store (admin / admin, local Docker only).
4. **Your side: WooCommerce API access (existing store).** Explain:
   - WooCommerce → Settings → Advanced → REST API → Add key;
   - choose **Read/Write** permissions;
   - copy the consumer key and secret immediately (shown once) into `.env` with `WOO_URL`;
   - Settings → Permalinks must **not** be "Plain", or `/wp-json/` routes fail;
   - plain HTTP works, because the client signs with OAuth 1.0a.
   - Recommend a dedicated key that can be revoked.
5. **Configuration.** A table of every env var with purpose and default, including `INSECURE_COOKIES` and `E2E_NO_WEB`.
6. **Architecture.**
   - A Mermaid `flowchart` of `apps/web → packages/woo → packages/db → packages/core` plus WooCommerce REST;
   - a short "How a save is synced" sequence: save → completeness gate → dependencies (categories, attributes) → product upsert → variations batch → stale meta cleanup → status and SyncLog;
   - the data-model summary (main Prisma models).
7. **Sync semantics.** Statuses, ordering, matching (wooId, then SKU), images, deletes, retries, error handling when WooCommerce is down (the save still succeeds and the product shows Retry), and the SyncLog.
8. **Data quality.** The completeness checks list, the publish gate, and the variation consistency rules (from plan 002) with the "Generate variations reconciles" workflow.
9. **CSV import/export.** Summarize the format from `csv.ts`, and state that absent columns don't overwrite data.
10. **Testing.** A table of the commands:
    - `npm run typecheck`;
    - `npm test` (unit, no services needed);
    - `npm run test:int` (needs WooCommerce; isolated `test.db`);
    - `npm run e2e` (needs WooCommerce; isolated `e2e.db`; Next.js on port 3100; projects `woo` and `pim`; screenshot baselines).
    Note that test databases are never reset and that tests use unique prefixes.
11. **Security notes.**
    - Single admin, with an HttpOnly JWT cookie.
    - Server actions use Next.js origin checks.
    - **Never commit or zip `.env` or `*.db`.** Both are gitignored. Submit via git, not a folder zip. If a key was ever shared, revoke it in WooCommerce and create a new one.
12. **Design decisions.** Link to `docs/adr/README.md` and list the ADR titles.
13. **Known limitations / next steps.** Include: no bidirectional sync (by design); synchronous push; single user; CSV cannot clear a custom field via an empty cell; and the deferred items listed in `plans/README.md`.
14. **Project layout.** A tree of the top-level folders with one line each.

Rules:
- Only document commands that exist. Root scripts: run the list-scripts command. Workspace scripts must be written with `-w <workspace>`.
- Use `<your key>`-style placeholders. Never paste real keys or passwords from anywhere.

**Verify**: the script check in "Done criteria" prints `OK`.

### Step 2: GLOSSARY.md

Write one short definition per term, using the code's names (in backticks where they are identifiers):
- Product, Simple / Variable / Grouped product, Variation;
- Attribute (global, `pa_*`), Term, Variation attribute ("used for variations"), Variation option;
- Custom field (definition, value, `pim_<key>` meta), Category (tree);
- SKU, `wooId`, Completeness, Publish gate;
- Sync status (`never` / `pending` / `synced` / `error`), Push, Import, Sync log, Demo catalog.

Each entry: 1–3 sentences, plus where it lives in code (file path).

**Verify**: `grep -c "^## \|^### \|^- \*\*" GLOSSARY.md` → at least 18.

### Step 3: ADRs

Create `docs/adr/0001-pim-is-source-of-truth.md` … `docs/adr/0013-custom-fields-as-meta.md`, one per decision in "Current state" (choose clear kebab-case slugs). Use this template:
```markdown
# NNNN. <Title>

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
<the forces: WooCommerce constraints, hackathon timeline, data-quality needs — 3–6 sentences, factual, from the code>

## Decision
<what we do, concretely, with the file(s) that implement it>

## Consequences
<positive and negative, including what users must do (e.g. Retry), and what would change the decision>
```
ADR 0012 (variation consistency) must state the alternatives considered:
- (a) auto-delete stale variations on product save, rejected because it silently loses prices and stock;
- (b) block every push including drafts, rejected for now and noted as an option;
- (c) the chosen flag + publish gate + Generate reconciles.

Write `docs/adr/README.md` as an index table: number, title, one-line summary.

**Verify**: `ls docs/adr | wc -l` → 14 (13 ADRs + README).

### Step 4: Secret and link hygiene

**Verify** (all must hold):
- `grep -rnE "ck_[0-9a-f]{20,}|cs_[0-9a-f]{20,}" README.md GLOSSARY.md docs/` prints nothing.
- `grep -n "SESSION_SECRET=" README.md` shows only placeholders, never a real-looking 32+ character value from `.env`.
- Every relative link in `README.md` and `docs/adr/README.md` points to an existing file. Check each `](...)` target with `test -e`.

## Test plan

Documentation only, so verification is by the checks above. The executor must also sanity-read each command in the Quickstart against `package.json` and `docker-compose.yml`.

## Done criteria

- [ ] `README.md`, `GLOSSARY.md`, `docs/adr/README.md` and 13 ADR files exist
- [ ] Script check prints `OK`:
  `node -e "const fs=require('fs');const s=Object.keys(require('./package.json').scripts);const used=[...new Set([...fs.readFileSync('README.md','utf8').matchAll(/npm run ([\w:-]+)(?![^\n]*-w )/g)].map(m=>m[1]))];const bad=used.filter(u=>!s.includes(u));console.log(bad.length?'MISSING '+bad.join(','):'OK')"`
- [ ] `grep -n "Permalinks" README.md` and `grep -n "Read/Write" README.md` both match
- [ ] `grep -n "never commit\|Never commit" README.md` matches
- [ ] Secret grep in Step 4 prints nothing
- [ ] `npm run typecheck` exits 0 (unchanged)
- [ ] Only in-scope files were created; no code changed (`git status`)

## STOP conditions

Stop and report back if:
- The drift-check greps fail (prerequisite plans not merged).
- The code contradicts a decided tradeoff listed above, for example deletes force-delete products. Document what the code does and report the contradiction; do not change code.
- You would need a value from `.env` to complete any section.

## Maintenance notes

- When a sync rule or completeness check changes, update README §7–8 and the relevant ADR. Supersede the ADR with a new numbered one rather than rewriting history.
- The README "Known limitations" should mirror the deferred items in `plans/README.md`.
