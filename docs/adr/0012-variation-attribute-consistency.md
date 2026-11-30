# 0012. Variation and attribute consistency: flag, gate, and reconcile

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
A variable product has attributes (some ticked "used for variations") and variations, each holding one term per variation attribute. These can drift apart: an attribute is unticked or removed, a term is deselected or deleted from a global attribute, two variations end up with the same options, or a variation imported from WooCommerce as "Any Color" has no option for an axis. WooCommerce then receives variations that do not match the product. Users have also entered prices, SKUs and stock on those variations.

## Decision
The consistency rules are computed, not stored. `variationIssues` (`packages/core/src/variations.ts`) returns, per variation, messages prefixed with its SKU on the product page (`data-testid="variation-issues"`):

- `<Attr> is not used for variations`
- `<Attr> is no longer on the product`
- `"<Term>" is not a selected <Attr> term`
- `no <Attr> selected`
- `more than one <Attr>`
- `same options as <SKU>`

Any issue fails the completeness check named `variation options` (`packages/core/src/completeness.ts`). Through the publish gate (ADR 0007), a published variable product with issues is not pushed and reads "Missing: ... variation options". **Generate variations** (`generateVariationsAction`) rebuilds the list from the current selection: variations whose options match a combination keep their SKU and prices, new combinations are added, and the rest are dropped. Removing a term from a global attribute marks the products that use it `pending` (`saveAttribute` in `packages/db/src/repo.ts`).

Decided with the product owner on 2026-11-30:
- only published products are blocked; drafts and private products still push;
- variations imported from WooCommerce as "Any <Attr>" are deliberately flagged as `no <Attr> selected`;
- saving a product or removing a term never deletes variations; they are only flagged (removing a term does remove that option from the variations that used it).

Alternatives considered:
- (a) Auto-delete stale variations when the product is saved. Rejected: it silently loses prices, SKUs and stock, and a mistaken untick would destroy data.
- (b) Block every push, drafts included. Rejected for now; it hinders work in progress. It stays an option if drafts with broken variations cause trouble in WooCommerce.
- (c) Chosen: flag the problem, block publishing, and let the user reconcile with Generate variations.

## Consequences
- No silent data loss; the user sees exactly which variation is wrong and why.
- A published product can be stuck at `error` until the user fixes or regenerates the variations.
- Variations are removed in the PIM only by explicit actions: Generate variations, the *Remove* checkbox in the variations editor, or changing the product type away from `variable` (`saveProduct` in `packages/db/src/repo.ts`).
- Variations are still sent as a batch by `syncVariations`, which removes remote variations the PIM no longer has, so the store matches the reconciled list after the next push.
