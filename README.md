# PIM System for WooCommerce

A Product Information Management (PIM) system that is the single place where a catalog is authored and checked, and that pushes it to a WooCommerce store over the REST API. It covers the three areas of the brief:

- **Catalog management**: simple, variable and grouped products, categories as a tree, images, stock, dimensions, custom fields, and a data-quality (completeness) score per product.
- **Attribute handling**: global attributes with terms (WooCommerce `pa_*` taxonomies), "used for variations" attributes, variation generation, and consistency checks between a product's attributes and its variations.
- **Data synchronization with WooCommerce**: a one-time (re-runnable) import, automatic push on save, bulk and full pushes, retry on failure, a log of every API call, and CSV import/export.

The PIM is the source of truth. After the initial import, data flows one way: PIM to WooCommerce ([ADR 0001](docs/adr/0001-pim-is-source-of-truth.md)). Terms used in the code and UI are defined in [GLOSSARY.md](GLOSSARY.md).

## Features

### Catalog management

| Page | What you can do |
|---|---|
| Dashboard (`/`) | Counts of products, synced, pending and error items, and average completeness. |
| Products (`/products`) | List (up to 500) with filters (search by name or SKU, type, sync state, publish status, category, quality), completeness bar and sync badge per row, bulk sync, create/edit/delete. A product page shows sync status, WooCommerce id, Retry, and the completeness checklist. |
| Categories (`/categories`) | Category tree with parents and children. |
| Custom fields (`/custom-fields`) | Field definitions (text, number, boolean, select) that become `pim_<key>` meta in WooCommerce. |

### Attribute handling

| Page | What you can do |
|---|---|
| Attributes (`/attributes`) | Global attributes and their terms. Saving pushes them to WooCommerce. |
| Product page | Pick terms per attribute, tick "Used for variations", **Generate variations** (one per combination, keeping the SKU and price of matching ones), and edit variation SKU, price, stock and image. Variations that no longer match are listed on the page. |

### Data synchronization

| Page | What you can do |
|---|---|
| Sync (`/sync`) | **Import from WooCommerce**, **Push all**, and the Sync log (every WooCommerce call: method, path, status, duration, request and response). |
| Import / Export (`/import-export`, `/api/export`) | CSV import and export of the catalog. |

## Quickstart (local demo)

Prerequisites: Node 20 or newer, and Docker.

1. `npm install`
2. `cp .env.example .env`
3. `npm run woo:up`, then wait until http://localhost:8088 answers (WordPress and MySQL start in Docker).
4. `npm run woo:setup`. It installs WordPress and WooCommerce, sets pretty permalinks, and creates a Read/Write REST key. It prints two lines, `WOO_CONSUMER_KEY=...` and `WOO_CONSUMER_SECRET=...`. Copy both into `.env`. **They are printed only once**, and running the command again creates another key.
5. In `.env`, set `ADMIN_PASSWORD` and `SESSION_SECRET` (at least 32 random characters).
6. `npm run db:push` (creates the SQLite database).
7. `npm run db:seed` (optional demo catalog, see below).
8. `npm run dev`, then open http://localhost:3000 and log in with `ADMIN_PASSWORD`.

The local WordPress admin is at http://localhost:8088/wp-admin with user `admin` and password `admin`. This is for the local Docker store only.

### Demo catalog

`npm run db:seed` builds a `DEMO-*` catalog and pushes it to WooCommerce:

- categories: Apparel (T-Shirts, Hoodies) and Home & Kitchen;
- attributes: Color (Black, White, Navy) and Size (S, M, L);
- custom fields: brand, material;
- products: `DEMO-MUG` (simple), `DEMO-TEE` (variable, 3x3), `DEMO-HOODIE` (variable, sizes), `DEMO-TOTE` (a deliberately incomplete draft, to show completeness below 100% and that drafts still sync) and `DEMO-BUNDLE` (grouped: mug and tee).

It is idempotent, only touches records with the demo slugs and SKUs, and never deletes other data. Re-running it overwrites manual edits to the demo records. Use `npm run db:seed -- --no-sync` to seed the PIM without pushing. It works with WooCommerce down: the PIM is seeded, the failures are printed with a hint to run `npm run woo:up` and then use Retry or Sync, then Push all, and the exit code is still 0. The exit code is 1 only if seeding the PIM itself fails.

## Your side: WooCommerce API access (existing store)

To connect the PIM to a store you already have:

1. In WordPress go to WooCommerce, Settings, Advanced, REST API, Add key.
2. Choose **Read/Write** permissions.
3. Copy the consumer key and secret immediately. WooCommerce shows them once. Put them in `.env` with `WOO_URL` (the store address).
4. Under Settings, Permalinks, the structure must **not** be "Plain", or the `/wp-json/` routes fail.
5. Plain HTTP works, because the client signs requests with OAuth 1.0a ([ADR 0010](docs/adr/0010-oauth1-request-signing.md)).

Use a dedicated key for the PIM so that it can be revoked on its own. Remember that a push overwrites what the store has for the products the PIM manages.

## Configuration

All variables live in one `.env` at the repository root (copy `.env.example`).

| Variable | Purpose | Default / example |
|---|---|---|
| `DATABASE_URL` | SQLite file. A relative `file:./x.db` is resolved against `packages/db/prisma`. | `file:./pim.db` |
| `WOO_URL` | WooCommerce base URL. | `http://localhost:8088` |
| `WOO_CONSUMER_KEY` | REST key (`ck_...`). | `ck_xxx` placeholder |
| `WOO_CONSUMER_SECRET` | REST secret (`cs_...`). | `cs_xxx` placeholder |
| `ADMIN_PASSWORD` | The single admin password. | `change-me` placeholder |
| `SESSION_SECRET` | Signs the session cookie. At least 32 characters, otherwise login fails. | placeholder |
| `INSECURE_COOKIES` | Optional. Set to `1` to send the session cookie without the `Secure` flag in a production build served over plain HTTP. | unset |
| `E2E_NO_WEB` | Optional. When set, the Playwright config does not start its own Next.js server. | unset |

Never put real values in documentation or commit them.

## Architecture

```mermaid
flowchart LR
  web["apps/web<br/>Next.js UI + server actions"] --> woo["packages/woo<br/>REST client, mappers, sync, import"]
  web --> db["packages/db<br/>Prisma + SQLite, repo"]
  woo --> db
  woo --> core["packages/core<br/>types, zod, completeness, variations, CSV"]
  db --> core
  web --> core
  woo -- "REST, OAuth 1.0a" --> wc[("WooCommerce")]
  e2e["apps/e2e<br/>Playwright"] -.-> web
  e2e -.-> wc
```

- `packages/core`: domain types, zod schemas, completeness, variation logic, CSV format, custom-field validation.
- `packages/db`: Prisma schema (SQLite), repository functions, mapping to domain objects, CSV import.
- `packages/woo`: OAuth 1.0a REST client (`oauth.ts`), mappers, sync, import from WooCommerce, catalog seeding.
- `apps/web`: Next.js 15 App Router UI. Mutations are server actions. A middleware checks the JWT session cookie.
- `apps/e2e`: Playwright projects `woo` (storefront) and `pim` (admin UI).

### How a save is synced

1. The form is validated on the server (zod) and saved. The product is marked `pending`.
2. `syncProduct` runs in the same request. For a `publish` product the completeness gate runs first; a failure stops the push and is recorded as the product's error.
3. Dependencies are pushed: categories (parents first) and attributes with their terms that are new or unsynced, and children of a grouped product that have no `wooId`.
4. The product is upserted in WooCommerce (by `wooId`, then by SKU).
5. Stale `pim_*` meta (cleared or deleted custom fields) is blanked in WooCommerce.
6. For variable products, the variations are sent in one batch call.
7. The product is marked `synced` (with `lastSyncedAt`) or `error` (with the message). Every call is written to the Sync log.

If WooCommerce is down, the save still succeeds. The product shows `error` and a Retry button.

### Data model (Prisma, `packages/db/prisma/schema.prisma`)

`Product` (type, status, SKU, prices, stock, `wooId`, `syncStatus`, `syncError`, `lastSyncedAt`) with `ProductImage`, `ProductCategory`, `ProductAttribute` and `ProductAttributeTerm`, `Variation` and `VariationOption`, `GroupedChild`, and `CustomFieldValue`. Shared records: `Category` (tree), `Attribute` and `AttributeTerm`, `CustomFieldDef`. `SyncLog` is an append-only record of API calls.

## Sync semantics

- **Statuses**: `never` (not pushed yet), `pending` (changed since the last push), `synced`, `error`.
- **Order**: a full push (Sync, Push all) sends categories (parents first), then attributes and their terms, then simple and variable products, then grouped products. A single product push first sends the categories and attributes it needs.
- **Matching**: products by stored `wooId`, falling back to a SKU lookup so no duplicate is created. Categories and attributes fall back to slug. Variations match by `wooId`, then SKU.
- **Variations**: sent in one batch (create, update, delete). Variations that exist in WooCommerce but not in the PIM are removed from WooCommerce by that batch.
- **Images**: sent as public URLs that WooCommerce downloads on the first push. The returned media id is stored, so later pushes reuse it.
- **Deletes**: deleting a product moves it to the WooCommerce trash (recoverable). Deleting a category or an attribute deletes it in WooCommerce permanently. Terms removed from an attribute are deleted remotely on the next push of that attribute.
- **Retries**: Retry on the product page, bulk sync on the products list, or Push all. A failed push never rolls back the save.
- **Custom fields**: pushed as `pim_<key>` meta. Clearing a value, or deleting the field, blanks the meta in WooCommerce, because the REST API cannot delete meta by key. Import ignores blank values.
- **Sync log**: the Sync page lists every WooCommerce call with request and response (truncated at 20,000 characters).

## Data quality

The completeness score is the share of passing checks:

| Product type | Checks |
|---|---|
| All | name, sku, description, image, category |
| Simple | price |
| Variable | variation attribute, variations, variation prices, variation options |
| Grouped | linked products |

**Publish gate**: only `publish` products must be 100% complete to be pushed. A blocked push reads `Not pushed: published products must be complete. Missing: ...`. Drafts and private products still push, whatever their score.

**Variation consistency** ([ADR 0012](docs/adr/0012-variation-attribute-consistency.md)). A variation is flagged when its options no longer match the product's variation attributes. The product page lists the problems in a block, each prefixed with the variation SKU:

- `<Attr> is not used for variations`
- `<Attr> is no longer on the product`
- `"<Term>" is not a selected <Attr> term`
- `no <Attr> selected`
- `more than one <Attr>`
- `same options as <SKU>`

Any issue fails the `variation options` check, so a published variable product cannot be pushed until it is fixed ("Missing: ... variation options"). Saving a product, unticking an attribute or removing a term never deletes variations — they stay and are flagged. Variations are removed only by an explicit action: **Generate variations**, ticking *Remove* on a row and saving the variations, or changing the product's type away from `variable` (which drops all its variations). **Generate variations** reconciles the list to the current selection and keeps the SKU and price of variations that still match. Variations imported from WooCommerce as "Any <Attr>" are flagged as `no <Attr> selected`. Removing a term from a global attribute removes that option from the variations that used it (they are then flagged `no <Attr> selected`) and marks the affected products `pending`.

## CSV import and export

One row per product and per variation. Columns: `type`, `sku`, `parent_sku`, `name`, `status`, `description`, `short_description`, `regular_price`, `sale_price`, `manage_stock`, `stock_quantity`, `stock_status`, `weight`, `length`, `width`, `height`, `categories`, `images`, `attributes`, `children`, plus `meta:<key>` for custom fields.

- `type` is `simple`, `variable`, `grouped` or `variation`.
- `categories`: `Parent > Child | Other`. `images`: URLs separated by `|`.
- `attributes`: on a parent `Color*=Red|Blue; Size=S` (`*` marks "used for variations"); on a variation `Color=Red; Size=S`.
- `children`: SKUs separated by `|` for grouped products.
- Columns that are absent from the file do not overwrite existing data. The format is documented at the top of `packages/core/src/csv.ts`.

## Testing

| Command | What it runs | Needs |
|---|---|---|
| `npm run typecheck` | `tsc` in every workspace | nothing |
| `npm test` | unit tests (vitest project `unit`) | nothing |
| `npm run test:int` | integration tests against real WooCommerce (project `int`), isolated database `test.db` | WooCommerce running, `.env` |
| `npm run e2e` | Playwright projects `woo` and `pim`, isolated database `e2e.db`, Next.js on port 3100, with screenshot baselines | WooCommerce running, `.env` |

Test databases are never reset. Tests create records with unique per-run prefixes instead ([ADR 0011](docs/adr/0011-isolated-test-databases.md)). Run one e2e run at a time, because the test server uses port 3100.

## Security notes

- A single admin password. The session is an HS256 JWT in an HttpOnly, SameSite=Lax cookie (`pim_session`, valid 7 days). A middleware redirects unauthenticated requests to `/login`.
- Server actions rely on the Next.js origin check. Export is a read-only GET.
- **Never commit or zip `.env` or `*.db`.** Both are gitignored. Submit the project through git, not by zipping the folder. If a key was ever shared, revoke it in WooCommerce and create a new one.
- The `admin` / `admin` WordPress login is for the local Docker store only.

## Design decisions

The reasons behind the main choices are in [docs/adr/README.md](docs/adr/README.md):

1. [The PIM is the source of truth](docs/adr/0001-pim-is-source-of-truth.md)
2. [Global attributes only](docs/adr/0002-global-attributes-only.md)
3. [Synchronous auto-sync on save](docs/adr/0003-synchronous-auto-sync.md)
4. [Images are public URLs](docs/adr/0004-public-image-urls.md)
5. [SKU is the business key](docs/adr/0005-sku-business-key.md)
6. [Trash on delete](docs/adr/0006-trash-on-delete.md)
7. [Completeness gate for published products](docs/adr/0007-completeness-gate.md)
8. [Single admin with a JWT session](docs/adr/0008-single-admin-jwt-session.md)
9. [SQLite and decimal-string prices](docs/adr/0009-sqlite-and-decimal-strings.md)
10. [OAuth 1.0a request signing](docs/adr/0010-oauth1-request-signing.md)
11. [Isolated test databases](docs/adr/0011-isolated-test-databases.md)
12. [Variation and attribute consistency](docs/adr/0012-variation-attribute-consistency.md)
13. [Custom fields as `pim_*` meta](docs/adr/0013-custom-fields-as-meta.md)

## Known limitations and next steps

- No bidirectional sync, by design: WooCommerce-side edits are overwritten by the next push.
- The push runs inside the request that saves, with no job queue.
- Single admin user, no roles.
- Local (non-global) product attributes are skipped on import.
- CSV cannot clear a custom field through an empty `meta:<key>` cell.
- The CSV grouped-link import does not reject a grouped product linked inside another grouped product.
- Authentication is enforced by the middleware only; there is no per-action session check.
- CSV export writes cells starting with `=`, `+`, `-` or `@` unescaped (spreadsheet formula injection).
- `next build` skips ESLint and there is no lint setup.
- `deleteFieldAction` has no automated test of its own; a published but incomplete product keeps a stale `pim_<key>` in WooCommerce until it is completed and pushed.
- `scripts/*.ts` are not type-checked.

More deferred items are listed in [plans/README.md](plans/README.md).

## Project layout

```
apps/
  web/            Next.js 15 admin UI, server actions, middleware auth
  e2e/            Playwright tests (projects: woo, pim) and the e2e catalog
packages/
  core/           domain types, zod schemas, completeness, variations, CSV
  db/             Prisma schema (SQLite), repository, CSV import
  woo/            WooCommerce client, mappers, sync, import, catalog seeding
scripts/          db:seed, integration-test setup, DB inspection helper
docker/           setup-woo.sh (WordPress + WooCommerce bootstrap)
docker-compose.yml  MySQL + WordPress on http://localhost:8088
docs/adr/         architecture decision records
plans/            implementation plans and status
GLOSSARY.md       terms used in the code and UI
```
