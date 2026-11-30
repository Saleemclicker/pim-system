# 0001. The PIM is the source of truth

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
WooCommerce can be edited from many places: its admin, plugins, orders flows. A two-way sync would need conflict detection, change tracking on both sides and a merge policy. The project has a short timeline and a single admin. A PIM is useful only if its data wins: the point is one place where product data is authored and checked. Existing stores still need a way to start, so the PIM must be able to read what the store already has.

## Decision
The PIM stores the master data. `importFromWoo` (`packages/woo/src/import.ts`) is a one-time, re-runnable pull that matches on `wooId`, then slug or SKU, so it creates no duplicates. After that, all changes flow PIM to WooCommerce through `syncProduct`, `syncAttribute`, `syncCategory` and `syncAll` (`packages/woo/src/sync.ts`). Imported records are marked `synced`. There is no code that reads WooCommerce edits back, other than a manual re-import.

## Consequences
- Simple, predictable sync: a push is an upsert of the PIM state.
- Edits made in WooCommerce to managed fields are overwritten by the next push. Users must edit in the PIM.
- Re-running the import overwrites PIM data with the store's data for matching records.
- This would change if the store needed to stay an editing surface (for example stock updated by orders). That would call for bidirectional sync, a separate decision.
