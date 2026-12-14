# 0002. Only global attributes are managed

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
WooCommerce has two kinds of product attributes. Global attributes are taxonomies (`pa_color`) with a shared term list, reusable across products, filterable in the storefront and addressable through `products/attributes` and `.../terms`. Local ("custom product") attributes live inside one product as free text with id 0. Consistent attribute handling, variation generation and consistency checks need stable identities for attributes and terms.

## Decision
The PIM models attributes and terms as global entities (`Attribute`, `AttributeTerm` in `packages/db/prisma/schema.prisma`) and pushes them as WooCommerce global attributes (`syncAttribute` in `packages/woo/src/sync.ts`). On import, a local attribute is not created; the product is imported without it and the reason is added to the import summary (`skipped`, "only global attributes are managed" in `packages/woo/src/import.ts`).

## Consequences
- Terms have ids, so variations reference real terms and can be validated (see ADR 0012).
- One shared vocabulary for the whole catalog.
- Data held only in local attributes in an existing store is not imported. Users must turn it into a global attribute first.
- Supporting local attributes would need a per-product free-text attribute model and would weaken variation checks.
