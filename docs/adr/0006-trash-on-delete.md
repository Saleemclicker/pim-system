# 0006. Deleting a product moves it to the WooCommerce trash

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
Deleting a product in the PIM must not leave it for sale in the store. A permanent delete cannot be undone and would lose order history links and the product's URL. Categories and attributes are structural and have no trash in the WooCommerce REST API; they must be deleted with `force`.

## Decision
`deleteProductRemote` calls `DELETE products/<wooId>` without `force`, which moves the product to the trash (`packages/woo/src/sync.ts`). An already-trashed or missing product is not an error. The PIM record is deleted only after the remote call succeeds (`deleteProductAction`); if WooCommerce cannot be reached, the user sees the error and the product stays. Grouped products that linked the deleted product are pushed again. Categories and attributes are deleted with `force: true`.

## Consequences
- A deleted product can be restored from the WooCommerce trash, but the PIM record is gone; restoring it in the PIM needs a re-import.
- WooCommerce keeps a trashed product's SKU reserved: creating a product with that SKU fails with `woocommerce_rest_product_not_created` ("already present in the lookup table"), and the PIM's SKU fallback (`GET products?sku=…&status=any`) does not see trashed products. Re-creating a deleted SKU in the PIM therefore fails at push time until the product is restored or permanently deleted in WooCommerce (verified against WooCommerce on 2026-12-01).
- Deleting is blocked while WooCommerce is unreachable.
