# 0007. Published products must be 100% complete to be pushed

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
A PIM exists to raise data quality. Pushing a published product without an image, a price or a category puts a broken listing on the storefront. At the same time, people need to save work in progress, and the demo needs to show products at different quality levels.

## Decision
`completeness()` (`packages/core/src/completeness.ts`) returns a 0 to 100 score and the list of failing checks. All products: name, sku, description, image, category. Simple: price. Variable: variation attribute, variations, variation prices, variation options. Grouped: linked products. `syncProduct` (`packages/woo/src/sync.ts`) refuses to push a `publish` product with any missing check and records `Not pushed: published products must be complete. Missing: ...` as its error. Drafts and private products are never blocked.

## Consequences
- The storefront never receives an incomplete published product through the PIM.
- Users can always save, and an incomplete draft still syncs (the demo product `DEMO-TOTE` shows this).
- A published product that becomes incomplete (for example after removing its image) shows `error` after the next save and keeps its previous WooCommerce state.
- Which checks count is a product decision; new checks go in `completeness.ts` and are described in the README.
