# Plan 003: Clear custom-field values in WooCommerce when they are cleared or deleted in the PIM

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat 4847a74..HEAD -- packages/woo/src/mappers.ts packages/woo/src/mappers.test.ts packages/woo/src/sync.ts packages/woo/src/import.ts packages/woo/src/sync.int.test.ts "apps/web/src/app/(app)/custom-fields/actions.ts"`
> None of these files are touched by plans 001/002, so any change is drift: compare with the excerpts and STOP on mismatch.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none functionally. Run it after 001 and 002 to keep the merge order simple.
- **Category**: bug (data synchronization)
- **Planned at**: commit `4847a74`, 2026-11-30

## Why this matters

The PIM pushes custom-field values to WooCommerce as product meta named `pim_<key>`. It only sends the values that currently exist. WooCommerce's REST API *upserts* the meta keys it receives and never deletes keys that are absent. So:

- clearing a custom field on a product (for example, emptying "Brand"), or
- deleting a custom field definition

leaves the old value in WooCommerce forever. A later "Import from WooCommerce" would even bring it back. The PIM is supposed to be the source of truth; this breaks it silently.

The fix has three parts:
- after each product push, blank any `pim_*` meta key that WooCommerce still holds but the PIM no longer sends;
- re-push affected products when a field definition is deleted;
- make the import ignore blank values.

## Current state

- `packages/woo/src/mappers.ts:63-66` (inside `toWooProduct`):
  ```ts
      meta_data: [
        { key: "pim_id", value: p.id },
        ...p.customFields.map((f) => ({ key: `pim_${f.key}`, value: f.value })),
      ],
  ```
  `WooProductBody.meta_data` is typed `{ key: string; value: string }[]`.
- `packages/woo/src/sync.ts`:
  - lines ~209-212:
    ```ts
    interface WooProductResponse {
      id: number;
      images: { id: number; src: string }[];
    }
    ```
  - inside `syncProduct` (line ~337):
    ```ts
        await ensureDependencies(ctx, productId, seen);
        const p = (await loadProduct(ctx.prisma, productId))!;

        const res = await upsertProduct(woo, p.wooId, p.sku, toWooProduct(p));
    ```
    `woo` here is the logged client (`loggedClient(...)`). Every call it makes is written to `SyncLog` automatically.
- `packages/woo/src/import.ts` (custom fields from meta):
  ```ts
      for (const m of wp.meta_data) {
        if (!m.key.startsWith("pim_") || m.key === "pim_id" || typeof m.value !== "string") continue;
  ```
- `apps/web/src/app/(app)/custom-fields/actions.ts:32-36`:
  ```ts
  export async function deleteFieldAction(form: FormData) {
    await prisma.customFieldDef.delete({ where: { id: String(form.get("id")) } });
    revalidatePath("/custom-fields");
    back({ msg: "Field deleted (its values were removed from all products)." });
  }
  ```
  `CustomFieldValue` rows cascade-delete with their definition (`schema.prisma`, model `CustomFieldValue`, `onDelete: Cascade`).
- Pattern for "re-push affected products" in an action: `deleteProductAction` in `apps/web/src/app/(app)/products/actions.ts`:
  ```ts
    const ctx = syncContext();
    for (const { parentId } of parents) await syncProduct(ctx, parentId);
  ```
  `syncProduct` never throws; it returns `{ ok, wooId, error }`. `syncContext` and `prisma` come from `@/lib/server`.
- Test patterns:
  - `packages/woo/src/mappers.test.ts` (unit; imports fixtures from `@pim/core/src/test-fixtures`);
  - `packages/woo/src/sync.int.test.ts`, the test "creates, then updates in place, with categories, image, custom fields" (around line 105). It creates a product with `{ customFields: { brand: "Acme" } }`, syncs it, and reads `remote.meta_data`. The helper `product(over, extra)` and the cleanup arrays `created.*` are defined at the top of that file.

Decided project rules this must respect:
- the PIM is the source of truth (push-only);
- auto-sync happens synchronously in server actions;
- a failed push never rolls back the PIM change; it only marks the product `error`.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Install | `npm install` | exit 0 |
| Env | `cp "/c/Users/shaik/Downloads/pim system/.env" ./.env` | exit 0 (never print or commit it) |
| DB + Prisma client | `npm run db:push` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0 |
| Unit tests | `npm test` | all pass |
| Sync int tests (needs WooCommerce on http://localhost:8088) | `npx vitest run --project int packages/woo/src/sync.int.test.ts` | all pass |
| All int tests | `npm run test:int` | all pass |

Environment: Windows + Git Bash; the worktree starts without `node_modules`/`.env`. Never run a DB reset.

## Scope

**In scope**:
- `packages/woo/src/mappers.ts`, `packages/woo/src/mappers.test.ts`
- `packages/woo/src/sync.ts` (`WooProductResponse` and `syncProduct` only)
- `packages/woo/src/import.ts` (the one `continue` condition)
- `packages/woo/src/sync.int.test.ts` (add one test)
- `apps/web/src/app/(app)/custom-fields/actions.ts` (`deleteFieldAction` only)
- `plans/README.md` (status row)

**Out of scope**:
- `packages/core/src/csv.ts`: CSV import still cannot clear a value via an empty `meta:` cell. Changing that breaks the CSV round-trip test and is deferred.
- `toWooProduct`'s output shape. Do not start sending `""` for every defined field on every push; only stale keys get blanked.
- `packages/db/**`, product actions and UI pages.

## Git workflow

Branch `advisor/003-custom-field-removal-sync`. Commit per step with one-line imperative messages. Do not push.

## Steps

### Step 0: Prepare the worktree

Run `npm install`, copy `.env`, `npm run db:push`, `npm run typecheck`, `npm test`.

**Verify**: all exit 0; `git check-ignore .env` prints `.env`.

### Step 1: Pure helper `staleMetaKeys`

In `mappers.ts`, add and export:
```ts
/**
 * `pim_*` meta keys that WooCommerce still holds with a non-empty value but the PIM no longer sends
 * (custom field cleared on the product, or field definition deleted). `pim_id` is never stale.
 */
export function staleMetaKeys(
  remote: { key: string; value: unknown }[] | undefined,
  sent: { key: string }[],
): string[] {
  const keep = new Set(sent.map((m) => m.key));
  const stale = (remote ?? []).filter(
    (m) => m.key.startsWith("pim_") && m.key !== "pim_id" && !keep.has(m.key) && m.value != null && m.value !== "",
  );
  return [...new Set(stale.map((m) => m.key))];
}
```
Add a `describe("staleMetaKeys")` in `mappers.test.ts` with these cases:
- returns `["pim_brand"]` when remote has `pim_brand: "Acme"` and sent has only `pim_id`;
- ignores `pim_id`, non-`pim_` keys (e.g. `_edit_lock`), and keys that are still sent;
- ignores remote values already `""`;
- de-duplicates repeated keys;
- handles an `undefined` remote.

**Verify**: `npm test` → all pass.

### Step 2: Blank stale keys after each product push

In `sync.ts`:
1. Add `meta_data?: { key: string; value: unknown }[];` to `WooProductResponse`.
2. In `syncProduct`, replace the `upsertProduct` line with:
   ```ts
       const body = toWooProduct(p);
       const res = await upsertProduct(woo, p.wooId, p.sku, body);
       // WooCommerce only upserts the meta it receives: blank pim_* values the PIM no longer has.
       const stale = staleMetaKeys(res.meta_data, body.meta_data);
       if (stale.length) {
         await woo.put(`products/${res.id}`, { meta_data: stale.map((key) => ({ key, value: "" })) });
       }
   ```
   Import `staleMetaKeys` from `./mappers`. If the extra PUT fails it throws inside the existing `try`, so the product is marked `error` and Retry works. That is the intended behaviour.

**Verify**: `npm run typecheck` exits 0; `npm test` passes.

### Step 3: Import ignores blanked meta

In `import.ts`, change the condition to:
```ts
    if (!m.key.startsWith("pim_") || m.key === "pim_id" || typeof m.value !== "string" || m.value === "") continue;
```

**Verify**: `npm run typecheck` exits 0.

### Step 4: Re-push products when a field definition is deleted

Rewrite `deleteFieldAction` in `custom-fields/actions.ts`:
```ts
export async function deleteFieldAction(form: FormData) {
  const id = String(form.get("id"));
  const affected = await prisma.customFieldValue.findMany({ where: { fieldId: id }, select: { productId: true } });
  await prisma.customFieldDef.delete({ where: { id } });
  // Push affected products so the pim_<key> meta is blanked in WooCommerce (PIM is the source of truth).
  const ctx = syncContext();
  let failed = 0;
  for (const { productId } of affected) if (!(await syncProduct(ctx, productId)).ok) failed++;
  revalidatePath("/custom-fields");
  back({
    msg:
      `Field deleted (its values were removed from ${affected.length} product(s)).` +
      (failed ? ` ${failed} could not be updated in WooCommerce — see Sync log.` : ""),
  });
}
```
Add the imports `syncContext` (from `@/lib/server`, already exporting `prisma` and `errorText`) and `syncProduct` (from `@pim/woo`).

**Verify**: `npm run typecheck` exits 0.

### Step 5: Integration test against the real WooCommerce

In `sync.int.test.ts`, inside `describe("simple products", ...)`, add:
```ts
  it("blanks a custom field in WooCommerce when it is cleared in the PIM", async () => {
    const id = await product({ sku: `${P}-CF` }, { customFields: { brand: "Acme" } });
    const r1 = await syncProduct(ctx, id);
    expect(r1.ok).toBe(true);
    await remember(id);
    const p = await prisma.product.findUniqueOrThrow({ where: { id } });
    const input = productInput.parse({ type: "simple", name: p.name, sku: p.sku, description: p.description, regularPrice: "10", images: [{ url: IMG, alt: "img" }] });
    await saveProduct(prisma, id, { ...input, customFields: { brand: "" } });
    const r2 = await syncProduct(ctx, id);
    expect(r2.ok).toBe(true);
    const remote = await woo.get<RemoteProduct>(`products/${r1.wooId}`);
    const brand = remote.meta_data.find((m) => m.key === "pim_brand");
    expect(brand?.value ?? "").toBe("");
  });
```
The `brand` field definition is created in this file's `beforeAll`.

**Verify**: `npx vitest run --project int packages/woo/src/sync.int.test.ts` → all pass, including the new test. Then `npm run test:int` → all pass.

## Test plan

- Unit: `staleMetaKeys` (5 cases) in `mappers.test.ts`. The existing `toWooProduct` test must still pass unchanged, because the body shape is unchanged.
- Integration: one new case in `sync.int.test.ts` that proves the value is blank in the real WooCommerce.
- The `deleteFieldAction` change is covered by typecheck plus the shared `syncProduct` path; no new e2e test.

## Done criteria

- [ ] `npm run typecheck` exits 0
- [ ] `npm test` exits 0, including the new `staleMetaKeys` tests
- [ ] `npm run test:int` exits 0, including "blanks a custom field in WooCommerce…"
- [ ] `grep -n "staleMetaKeys" packages/woo/src/sync.ts` finds the call
- [ ] `grep -n 'm.value === ""' packages/woo/src/import.ts` finds the new condition
- [ ] Only in-scope files changed

## STOP conditions

Stop and report back if:
- The WooCommerce response to `PUT/POST products` does not include `meta_data`. Check the SyncLog or a quick `woo.get` in the int test. If it is missing, the approach needs a different design.
- The new int test shows the value still `"Acme"` after the blanking PUT. That means WooCommerce ignored it, so report the response body.
- Any existing test fails, or the fix seems to require touching `csv.ts` or `packages/db`.

## Maintenance notes

- An extra PUT happens only when stale keys exist, so normal pushes cost no extra call.
- Blanked keys remain in WooCommerce with value `""`. REST cannot delete meta by key without its meta id. That is harmless, and the import now skips them.
- Deferred: allowing an empty `meta:<key>` CSV cell to clear a value (needs `parseCsv` plus round-trip test changes).
- Plan 005 documents this in the custom-fields ADR.
