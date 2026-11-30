# Plan 002: Detect variations that no longer match the product's attributes, and block publishing them

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat 4847a74..HEAD -- packages/core/src/variations.ts packages/core/src/completeness.ts packages/core/src/completeness.test.ts packages/core/src/variations.test.ts packages/db/src/repo.ts "apps/web/src/app/(app)/products/[id]/page.tsx" "apps/web/src/app/(app)/products/variations-editor.tsx"`
> Plan 001 (a dependency) is expected to have changed `packages/db/src/repo.ts` in `saveProduct` and `setVariations`. That is fine. `saveAttribute` must still match the excerpt below. Any other mismatch with the excerpts is a STOP condition.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: MED
- **Depends on**: plans/001-server-side-input-contracts.md (both touch `repo.ts`)
- **Category**: bug (attribute handling)
- **Planned at**: commit `4847a74`, 2026-11-30

## Why this matters

A variable product's variations are built from its "variation attributes", meaning product attributes ticked *Used for variations*, with selected terms. Variations can silently go stale in three ways:

1. **Product edit.** The user unticks *Used for variations*, deselects a term, or removes the attribute on the product form. `saveProduct` keeps all variations unchanged.
2. **Term removal.** The user removes a term on the Attributes page. `saveAttribute` deletes the term, and the database cascade deletes the `VariationOption` rows that used it. Variations lose an axis, and affected products are not marked for re-push.
3. **No detection.** `completeness()` only checks that a variation attribute exists, that variations exist, and that they have prices. A product in this state still scores 100% and is pushed. WooCommerce then shows variations with options the parent doesn't offer, or "Any …" variations, and the storefront breaks.

**Decided behaviour (record this in the ADR in plan 005):**
- Never silently delete variations.
- Detect mismatches, show them on the product page, and treat them as a completeness failure. Published products are then not pushed, because of the existing completeness gate.
- The existing **Generate variations** button is the reconcile action. It already keeps matching variations, including their SKU and prices, and drops the ones that no longer match.
- Drafts and private products are still pushed, consistent with the existing rule that only `publish` is gated.
- Removing a term from a global attribute marks the products using that term as `pending`.

## Current state

Files:
- `packages/core/src/variations.ts`: `cartesian`, `optionKey`, `generateVariations` (pure functions).
- `packages/core/src/completeness.ts`: completeness score; variable-product checks at lines 25–29:
  ```ts
  } else if (p.type === "variable") {
    checks.push(["variation attribute", p.attributes.some((a) => a.usedForVariations && a.terms.length > 0)]);
    checks.push(["variations", p.variations.length > 0]);
    checks.push(["variation prices", p.variations.every((v) => filled(v.regularPrice))]);
  } else {
  ```
- `packages/core/src/completeness.test.ts`: has this test, which you will have to adjust (Step 2):
  ```ts
    const withVariations = makeProduct({
      type: "variable",
      regularPrice: null,
      attributes: [
        { attribute: color, terms: color.terms, visible: true, usedForVariations: true },
      ],
      variations: [makeVariation(), makeVariation({ id: "v2", sku: "X", regularPrice: null })],
    });
    expect(completeness(withVariations).missing).toEqual(["variation prices"]);
  ```
- `packages/core/src/test-fixtures.ts`: the fixtures `color` (terms Red, Blue) and `size` (terms S, M, L). `makeVariation()` defaults to options `[Color=Red, Size=S]`.
- Domain types (`packages/core/src/types.ts`):
  - `Product.attributes: ProductAttribute[]`, where each entry has `{ attribute: {id,name,slug,wooId}, terms: Term[], visible, usedForVariations }`;
  - `Variation.options: VariationOption[]`, where each entry has `{ attribute, term }`;
  - the doc comment on `VariationOption` says "One Term per variation Attribute".
- `packages/db/src/repo.ts`, `saveAttribute` (lines ~176–197):
  ```ts
      if (a.terms) {
        const slugs = a.terms.map((t) => t.slug);
        await tx.attributeTerm.deleteMany({ where: { attributeId: attr.id, slug: { notIn: slugs } } });
  ```
- `apps/web/src/app/(app)/products/[id]/page.tsx`: server component. It computes `const c = completeness(product);` and renders:
  ```tsx
            <VariationsEditor
              key={variationRows.map((r) => `${r.id}:${r.wooId}`).join(",")}
              productId={id}
              rows={variationRows}
              canGenerate={product.attributes.some((a) => a.usedForVariations && a.terms.length > 0)}
            />
  ```
- `apps/web/src/app/(app)/products/variations-editor.tsx`: client component. Its props are `{ productId, rows, canGenerate }`, and it renders `<div id="variations" />` right inside the `<Card>`.
- Visual baselines exist at `apps/e2e/__screenshots__/pim/visual.spec.ts/tee-variations.png` and `tee-completeness.png`. The E2E tee is consistent (full Color × Size), so nothing may change visually for a consistent product.

Conventions:
- Pure domain logic goes in `@pim/core` with unit tests next to it.
- UI uses Tailwind utility classes. Alerts elsewhere look like `rounded-md bg-red-50 px-3 py-2 text-sm text-red-700`; use the amber equivalent for warnings.
- E2E selectors use `data-testid`.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Install | `npm install` | exit 0 |
| Env | `cp "/c/Users/shaik/Downloads/pim system/.env" ./.env` | exit 0 (never print or commit it) |
| DB + Prisma client | `npm run db:push` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0 |
| Unit tests | `npm test` | all pass |
| DB int tests | `npx vitest run --project int packages/db` | all pass |
| All int tests (WooCommerce on :8088) | `npm run test:int` | all pass |
| E2E (WooCommerce on :8088, uses port 3100, only one e2e run at a time) | `npm run e2e` | all pass (woo 4 + pim 17) |

Environment: Windows + Git Bash; the worktree starts without `node_modules`/`.env`. Never run a DB reset (`--force-reset`).

## Scope

**In scope**:
- `packages/core/src/variations.ts`, `packages/core/src/variations.test.ts`
- `packages/core/src/completeness.ts`, `packages/core/src/completeness.test.ts`
- `packages/db/src/repo.ts` (`saveAttribute` only)
- `packages/db/src/repo.int.test.ts` (created by plan 001; append a `describe` block)
- `apps/web/src/app/(app)/products/[id]/page.tsx`
- `apps/web/src/app/(app)/products/variations-editor.tsx`
- `plans/README.md` (status row)

**Out of scope**:
- `packages/woo/**`: the sync gate already uses `completeness()`, so no change is needed.
- `generateVariations` / `generateVariationsAction`: they already reconcile correctly; do not change them.
- `saveProduct`: do NOT auto-delete or auto-modify variations.
- Visual baseline PNGs: never update screenshots (`--update-snapshots` is forbidden).

## Git workflow

Branch `advisor/002-variation-attribute-consistency`. Commit per step with one-line imperative messages. Do not push.

## Steps

### Step 0: Prepare the worktree

Run `npm install`, copy `.env` (see table), `npm run db:push`, `npm run typecheck`, `npm test`.

**Verify**: all exit 0; `git check-ignore .env` prints `.env`.

### Step 1: `variationIssues()` in core

In `packages/core/src/variations.ts`, add (import `Product` from `./types`):
```ts
export interface VariationIssue {
  variationId: string;
  sku: string;
  message: string;
}

/**
 * Variations whose options no longer match the product's variation attributes
 * (ticked "used for variations" with selected terms). Empty for non-variable products.
 */
export function variationIssues(p: Pick<Product, "type" | "attributes" | "variations">): VariationIssue[] {
  if (p.type !== "variable") return [];
  const axes = p.attributes.filter((a) => a.usedForVariations);
  const issues: VariationIssue[] = [];
  const seen = new Map<string, string>(); // optionKey -> sku
  for (const v of p.variations) {
    const add = (message: string) => issues.push({ variationId: v.id, sku: v.sku, message });
    const counts = new Map<string, number>();
    for (const o of v.options) {
      counts.set(o.attribute.id, (counts.get(o.attribute.id) ?? 0) + 1);
      const axis = axes.find((a) => a.attribute.id === o.attribute.id);
      if (!axis) {
        const onProduct = p.attributes.some((a) => a.attribute.id === o.attribute.id);
        add(onProduct ? `${o.attribute.name} is not used for variations` : `${o.attribute.name} is no longer on the product`);
      } else if (!axis.terms.some((t) => t.id === o.term.id)) {
        add(`"${o.term.name}" is not a selected ${axis.attribute.name} term`);
      }
    }
    for (const axis of axes) {
      const n = counts.get(axis.attribute.id) ?? 0;
      if (n === 0) add(`no ${axis.attribute.name} selected`);
      if (n > 1) add(`more than one ${axis.attribute.name}`);
    }
    const key = optionKey(v.options);
    const twin = seen.get(key);
    if (twin !== undefined) add(`same options as ${twin}`);
    else seen.set(key, v.sku);
  }
  return issues;
}
```
Add tests in `packages/core/src/variations.test.ts`, using `makeProduct`, `makeVariation`, `color` and `size` from `./test-fixtures`:
- consistent product (Color + Size axes with all terms, variations Red/S and Blue/S) → `[]`;
- non-variable product → `[]`;
- term deselected on the product (Color axis has only Red, variation is Blue/S) → one issue containing `"Blue" is not a selected Color term`;
- Size not ticked for variations (`usedForVariations: false`) → issue "Size is not used for variations";
- Size attribute removed from the product → "Size is no longer on the product";
- variation missing the Size option (`options: [{ attribute: color, term: color.terms[0]! }]`) → "no Size selected";
- two variations with identical options → one "same options as …" issue.

**Verify**: `npm test` → all pass.

### Step 2: Completeness check "variation options"

In `completeness.ts`, add one line after the "variation prices" check:
```ts
    checks.push(["variation options", variationIssues(p).length === 0]);
```
Import `variationIssues` from `./variations`. With zero variations this check passes, so the existing "variations" check stays the only failure in that case.

Update the existing test in `completeness.test.ts` so it still tests what it intends (only prices missing). Replace the `withVariations` fixture's `attributes` and `variations` with:
```ts
      attributes: [
        { attribute: color, terms: color.terms, visible: true, usedForVariations: true },
        { attribute: size, terms: size.terms, visible: true, usedForVariations: true },
      ],
      variations: [
        makeVariation(),
        makeVariation({ id: "v2", sku: "X", regularPrice: null, options: [{ attribute: color, term: color.terms[1]! }, { attribute: size, term: size.terms[0]! }] }),
      ],
```
Keep its assertion `toEqual(["variation prices"])`. Add a new test: a published variable product where the Blue variation's term was deselected → `missing` contains `"variation options"` and `score < 100`.

**Verify**: `npm test` → all pass.

### Step 3: Mark products pending when a term is removed from an attribute

In `repo.ts` `saveAttribute`, inside `if (a.terms) {` and **before** the `deleteMany`, add:
```ts
      const removed = await tx.attributeTerm.findMany({
        where: { attributeId: attr.id, slug: { notIn: slugs } },
        select: { id: true },
      });
      if (removed.length) {
        const termIds = removed.map((t) => t.id);
        const viaProduct = await tx.productAttributeTerm.findMany({
          where: { termId: { in: termIds } },
          select: { productAttribute: { select: { productId: true } } },
        });
        const viaVariation = await tx.variationOption.findMany({
          where: { termId: { in: termIds } },
          select: { variation: { select: { productId: true } } },
        });
        const productIds = [
          ...new Set([
            ...viaProduct.map((x) => x.productAttribute.productId),
            ...viaVariation.map((x) => x.variation.productId),
          ]),
        ];
        if (productIds.length) {
          await tx.product.updateMany({ where: { id: { in: productIds }, syncStatus: "synced" }, data: { syncStatus: "pending" } });
        }
      }
```
Use sequential `await`s, not `Promise.all`, inside the interactive transaction.

Append to `packages/db/src/repo.int.test.ts` a `describe("saveAttribute", ...)` test:
- create an attribute with terms Red and Blue (unique `R`-prefixed slug);
- create a variable product using both terms with `usedForVariations: true`, plus a Blue variation via `setVariations`;
- set the product's `syncStatus` to `"synced"` with `prisma.product.update`;
- call `saveAttribute` with only Red;
- assert the product is now `pending`, and that `loadProduct` shows the Blue variation with no Color option.

**Verify**: `npx vitest run --project int packages/db` → all pass.

### Step 4: Show the issues on the product page

In `variations-editor.tsx`, add an optional prop `issues?: string[]` (default `[]`). Right after `<div id="variations" />`, render the block below **only** when `issues.length > 0`; change nothing else in the markup:
```tsx
      {issues.length > 0 && (
        <div data-testid="variation-issues" role="alert" className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <p className="font-medium">Some variations no longer match this product's attributes:</p>
          <ul className="mt-1 list-disc pl-5">
            {issues.map((m) => <li key={m}>{m}</li>)}
          </ul>
          <p className="mt-1">
            Click <strong>Generate variations</strong> to rebuild them from the current attributes (matching variations keep their SKU and prices), or remove the listed rows and save.
          </p>
        </div>
      )}
```
In `products/[id]/page.tsx`, import `variationIssues` from `@pim/core`. Pass `issues={variationIssues(product).map((i) => `${i.sku}: ${i.message}`)}` to `<VariationsEditor>`. Keep the `key` prop and the other props unchanged.

**Verify**: `npm run typecheck` exits 0; `npm test` passes.

### Step 5: Regression with WooCommerce and the UI

**Verify**:
- `npm run test:int` → all pass.
- `npm run e2e` → all pass, including the visual tests with no screenshot diffs.

If WooCommerce is not running, report that rather than starting Docker.

## Test plan

- Unit: 7 new `variationIssues` cases in `variations.test.ts`; 1 adjusted and 1 new case in `completeness.test.ts`.
- DB integration: 1 new `saveAttribute` case in `repo.int.test.ts`.
- Regression: `test:int` (the sync of a consistent variable product still works) and `e2e`. The "variable product" UI flow and visual baselines must stay green.

## Done criteria

- [ ] `npm run typecheck` exits 0
- [ ] `npm test` exits 0 (new tests present)
- [ ] `npx vitest run --project int packages/db` exits 0
- [ ] `npm run test:int` exits 0
- [ ] `npm run e2e` exits 0 with no screenshot updates (`git status` shows no changed `.png`)
- [ ] `grep -n "variation options" packages/core/src/completeness.ts` finds the new check
- [ ] Only in-scope files changed (`git status`)

## STOP conditions

Stop and report back if:
- `saveAttribute` or the `completeness.ts` excerpt differs from this plan.
- A visual screenshot test fails. Do not update baselines; report the diff.
- An existing e2e or int test fails because a product the tests build is now considered inconsistent. That would mean a test fixture creates partial variations. Report which one instead of changing the rule.
- You feel the need to change `generateVariations`, `saveProduct` or anything in `packages/woo`.

## Maintenance notes

- The sync error message for a blocked publish will read "Missing: variation options". The details are on the product page. A future improvement could include the first issues in `syncError`, in `packages/woo/src/sync.ts`.
- Variations imported from WooCommerce that use "Any <attribute>" will show up as "no X selected". This is intended: the PIM model requires one term per variation attribute. Re-generating fixes them.
- Plan 005 (docs) must describe this behaviour in an ADR: flag + publish gate, never auto-delete, Generate variations reconciles, term removal marks products pending.
- Reviewer: confirm nothing renders differently for consistent products, and that the issue block appears only when issues exist.
