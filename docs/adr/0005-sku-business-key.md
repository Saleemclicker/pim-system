# 0005. SKU is the business key; `wooId` is a cached link

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
A push has to update the right WooCommerce record. Relying only on a stored WooCommerce id breaks when the record was deleted or recreated, or when a previous push created it but the PIM never recorded the id (a crash or timeout). That leads to duplicate products. WooCommerce enforces unique SKUs, so the SKU identifies a product and a variation across both systems.

## Decision
`sku` is required and unique in the PIM (`@unique` on `Product.sku` in `packages/db/prisma/schema.prisma`). The PIM stores `wooId` after a push. `upsertProduct` in `packages/woo/src/sync.ts` tries `PUT products/<wooId>`; on a 404 or when there is no `wooId`, it looks the product up by SKU (`status=any`) and updates it, and only then creates a new one. Variations match by `wooId` then SKU in `syncVariations`. Categories and attributes fall back to the slug. Import matches the same way.

## Consequences
- Pushes are idempotent: a retry after a partial failure adopts the existing record instead of duplicating it.
- Changing a SKU in the PIM after the first push relies on `wooId` to find the record. If that link is lost, the old record stays in WooCommerce and a new one is created.
- Duplicate SKUs are rejected on save with a message on the SKU field.
