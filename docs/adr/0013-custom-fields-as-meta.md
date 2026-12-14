# 0013. Custom fields are pushed as `pim_*` meta and blanked when cleared

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
Catalogs need extra properties (brand, material) that WooCommerce products do not have as core fields. WooCommerce stores arbitrary data as product meta. The REST API upserts only the meta keys it receives and cannot delete a meta key, so a value cleared in the PIM would otherwise stay in the store, and a deleted field definition would leave orphan meta.

## Decision
A definition (`CustomFieldDef`: key, label, type `text`, `number`, `boolean` or `select`) is global and a value (`CustomFieldValue`) belongs to a product. Values are validated on save (`customFieldValueError` in `packages/core/src/custom-fields.ts`, used by `packages/db/src/repo.ts`). `toWooProduct` sends each value as `pim_<key>` meta, plus `pim_id` (`packages/woo/src/mappers.ts`). After the upsert, `staleMetaKeys` finds `pim_*` meta that WooCommerce still holds with a non-empty value that the PIM no longer sends, and `syncProduct` overwrites it with an empty string. Deleting a definition re-pushes the affected products (`deleteFieldAction`). Import reads `pim_*` meta back and ignores blank values.

## Consequences
- Custom fields round-trip, and clearing or deleting is reflected in WooCommerce as an empty value (the key remains, with a blank value).
- Anything starting with `pim_` is treated as owned by the PIM.
- A published product that fails the completeness gate is not pushed, so its stale meta stays until it is completed and pushed.
- Clearing a field through an empty `meta:<key>` CSV cell is not supported yet.
