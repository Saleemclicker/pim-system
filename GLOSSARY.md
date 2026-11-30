# Glossary

Terms as used in the code and the UI. Identifiers are in backticks.

## Catalog

- **Product**: the sellable record, keyed by SKU. Has a type, a status (`draft`, `publish`, `private`), prices, stock, images, categories, attributes and custom fields. Defined in `packages/core/src/types.ts`; stored by the `Product` model in `packages/db/prisma/schema.prisma`.
- **Simple product** (`simple`): one product with its own price and stock. `packages/core/src/types.ts`.
- **Variable product** (`variable`): a product whose sellable versions are its variations. It has no price of its own; the variations carry the prices. `packages/core/src/types.ts`.
- **Grouped product** (`grouped`): a product that only links to other products (its `children`). It is pushed after its children. `packages/core/src/types.ts`, `packages/woo/src/sync.ts`.
- **Variation**: one purchasable combination of a variable product, with its own SKU, price, stock and image, and one option per variation attribute. `packages/core/src/variations.ts`, model `Variation`.
- **Category**: a node in a tree (a category may have a parent). Pushed parents first. Model `Category` in `packages/db/prisma/schema.prisma`, sync in `packages/woo/src/sync.ts`.
- **SKU**: the unique, required business key of a product or variation. Used to find the matching WooCommerce record when no `wooId` is known. `packages/db/prisma/schema.prisma`, `packages/woo/src/sync.ts`.

## Attributes

- **Attribute (global, `pa_*`)**: a named property such as Color, with a fixed list of terms. In WooCommerce it is a global attribute taxonomy whose slug is `pa_<slug>`. Local per-product attributes are not managed. `packages/db/src/repo.ts` (`saveAttribute`), `packages/woo/src/sync.ts` (`syncAttribute`).
- **Term**: one value of an attribute, such as Red. Stored as `AttributeTerm` and pushed with its attribute. `packages/core/src/types.ts`.
- **Variation attribute ("used for variations")**: an attribute on a variable product that has the "Used for variations" box ticked and at least one term selected. Each variation must have exactly one term of each. `packages/core/src/variations.ts`.
- **Variation option**: the pair (attribute, term) that a variation holds for one variation attribute. `variationIssues` flags options that no longer match. `packages/core/src/variations.ts`.

## Custom fields

- **Custom field**: a user-defined extra product property. The *definition* (`CustomFieldDef`: key, label, type `text`, `number`, `boolean` or `select`) is global; the *value* (`CustomFieldValue`) belongs to one product. `packages/core/src/custom-fields.ts`, `packages/db/prisma/schema.prisma`.
- **`pim_<key>` meta**: how a custom field value reaches WooCommerce, as product meta data. Clearing a value or deleting the definition sends an empty value. `packages/woo/src/mappers.ts` (`staleMetaKeys`).

## Quality and sync

- **Completeness**: the 0 to 100 score of a product, from checks such as name, SKU, description, image, category, and price or variation checks by type. The failing checks are listed in `missing`. `packages/core/src/completeness.ts`.
- **Publish gate**: the rule that a `publish` product must be 100% complete to be pushed. Drafts and private products are not blocked. `packages/woo/src/sync.ts` (`syncProduct`).
- **`wooId`**: the id WooCommerce assigned to a PIM record (product, variation, category, attribute, term, image). Stored after the first push or import. `packages/db/prisma/schema.prisma`.
- **Sync status**: where a record stands against WooCommerce. `never` (not pushed), `pending` (changed since the last push), `synced`, `error` (the push failed; the message is in `syncError`). `packages/core/src/types.ts` (`SYNC_STATUSES`).
- **Push**: sending PIM data to WooCommerce, either for one product (`syncProduct`, on save, Retry, or bulk sync) or for everything (`syncAll`, "Push all"). `packages/woo/src/sync.ts`.
- **Import**: the one-time, re-runnable pull of a WooCommerce catalog into the PIM. After it, the PIM is the source of truth. `packages/woo/src/import.ts`.
- **Sync log**: the append-only `SyncLog` of every WooCommerce API call, shown on the Sync page. `packages/woo/src/sync.ts` (`loggedClient`), model `SyncLog`.
- **Demo catalog**: the `DEMO-*` products, categories, attributes and custom fields created by `npm run db:seed`. The seeding engine is shared with the e2e catalog. `packages/woo/src/demo-catalog.ts`, `packages/woo/src/catalog-seed.ts`, `scripts/seed.ts`.
