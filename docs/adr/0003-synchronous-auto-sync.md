# 0003. Auto-sync runs synchronously on save

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
Users expect the store to reflect a save. A job queue, workers and retries add infrastructure that a single-admin, demo-scale system does not need. WooCommerce can be slow or down, and a failed push must not lose the user's edit.

## Decision
`saveProductAction` (`apps/web/src/app/(app)/products/actions.ts`) commits the save, then calls `syncProduct` in the same request. `syncProduct` never throws: it writes `synced` or `error` plus the message to the product and returns the outcome (`packages/woo/src/sync.ts`). A failed push does not roll back the save. The product page shows the error and a Retry button (`retrySyncAction`); the list offers bulk sync, and Sync, Push all retries everything. Attribute saves also push right away and ignore failures, leaving the record `pending` or `error`.

## Consequences
- No extra services and an immediate result for the user.
- A save takes as long as the push (categories, attributes, product, variations, images downloaded by WooCommerce).
- When WooCommerce is down, the PIM and the store diverge until someone retries. The status badge and the dashboard counts show it.
- A queue with background retries would be the next step if volume grows.
