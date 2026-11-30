# Plan 001: Validate every product/variation server-action input on the server

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat 4847a74..HEAD -- packages/core/src/schemas.ts packages/core/src/index.ts packages/db/src/repo.ts "apps/web/src/app/(app)/products/actions.ts"`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: S–M
- **Risk**: LOW
- **Depends on**: none
- **Category**: security / bug
- **Planned at**: commit `4847a74`, 2026-11-30

## Why this matters

The product and variation server actions trust a client-supplied JSON `payload`. Only the scalar product fields go through zod. Attributes, term ids, linked child ids, custom-field values and variation ids reach the database unchecked. The concrete problems:

- **Cross-product writes.** `setVariations` updates a variation by `id` without checking that it belongs to the product being edited, so a crafted row can rewrite another product's variation.
- **Unvalidated custom-field values.** They are not checked against their field definition: a `number` field accepts `"abc"` and a `select` field accepts values outside its options. CSV import reaches this path without any crafted request.
- **Missing variation price rule.** Variations allow a sale price ≥ the regular price, which products already forbid.
- **Loose variation image URL.** Variation image URLs accept non-http(s) schemes.
- **Unguarded payload parse.** A malformed payload throws an unhandled error (500) instead of showing a form message.

After this plan, every input is validated at the server boundary and repo writes enforce ownership and integrity.

## Current state

Files involved:
- `packages/core/src/schemas.ts`: zod input schemas (convention: all input validation lives here).
- `packages/core/src/index.ts`: barrel (`export * from "./schemas";` etc.).
- `packages/db/src/repo.ts`: `saveProduct` (transaction, lines ~26–119) and `setVariations` (lines ~122–154).
- `apps/web/src/app/(app)/products/actions.ts`: `saveProductAction` (line ~45) and `saveVariationsAction` (line ~152).

`apps/web/src/app/(app)/products/actions.ts:45-57` today:
```ts
export async function saveProductAction(_prev: FormState, form: FormData): Promise<FormState> {
  const payload = JSON.parse(String(form.get("payload"))) as ProductFormPayload;
  const parsed = productInput.safeParse(payload);
  if (!parsed.success) return { errors: issuesToErrors(parsed.error.issues), message: "Please fix the highlighted fields." };

  let id: string;
  try {
    id = await saveProduct(prisma, payload.id, {
      ...parsed.data,
      attributes: payload.attributes.filter((a) => a.termIds.length > 0),
      childIds: parsed.data.type === "grouped" ? payload.childIds : [],
      customFields: payload.customFields,
    });
```
`actions.ts:152-168` (variations):
```ts
export async function saveVariationsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get("productId"));
  const rows = JSON.parse(String(form.get("payload"))) as VariationRowPayload[];
  ...
    const parsed = variationInput.safeParse(r);
  ...
    writes.push({ id: r.id, ...parsed.data, termIds: r.termIds });
```
`packages/db/src/repo.ts:138-140` (inside `setVariations`):
```ts
      if (v.id) {
        const prev = await tx.variation.findUniqueOrThrow({ where: { id: v.id } });
        await tx.variation.update({
```
`packages/db/src/repo.ts:100-115` (inside `saveProduct`):
```ts
    if (w.customFields) {
      const defs = await tx.customFieldDef.findMany();
      for (const def of defs) {
        if (!(def.key in w.customFields)) continue;
        const value = w.customFields[def.key]!.trim();
        if (value === "") {
```
`packages/core/src/schemas.ts:70-78`:
```ts
export const variationInput = z.object({
  sku: skuSchema,
  regularPrice: money.default(null),
  salePrice: money.default(null),
  manageStock: bool.default(false),
  stockQuantity: int.default(null),
  stockStatus: z.enum(STOCK_STATUSES).default("instock"),
  imageUrl: z.preprocess(emptyToNull, z.string().url().nullable()).default(null),
});
```
The product rule to mirror (`schemas.ts`, end of `productInput`):
```ts
  .refine(
    (p) => p.salePrice === null || p.regularPrice === null || Number(p.salePrice) < Number(p.regularPrice),
    { message: "Sale price must be lower than regular price", path: ["salePrice"] },
  );
```
`imageInput` already restricts product images to http(s):
```ts
  url: z.string().trim().url().refine((u) => /^https?:\/\//.test(u), "Must be an http(s) URL"),
```

Custom field definitions (`packages/db/prisma/schema.prisma`, model `CustomFieldDef`):
- `type` is one of `text | number | boolean | select`;
- `options` is a JSON string array, used for `select`.

The product form (`apps/web/src/app/(app)/products/product-form.tsx:271-283`) sends these values:
- boolean fields: `"yes"` or `"no"`;
- select fields: one of the options;
- any field: `""` means "unset".

Conventions:
- zod v4 (`zod@^4.6.7`).
- Repo functions throw plain `Error` with a user-readable message. The actions catch it and show it through `errorText(e)` from `apps/web/src/lib/server.ts`.
- Unit tests sit next to the code (`packages/core/src/schemas.test.ts` is the pattern).
- DB integration tests are `*.int.test.ts` and use a unique per-run prefix. Pattern: `packages/db/src/csv-import.int.test.ts`, which begins:
  ```ts
  const prisma = createPrisma();
  const R = `csv${Date.now().toString(36)}`;
  afterAll(() => prisma.$disconnect());
  ```

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Install | `npm install` | exit 0 |
| Env | `cp "/c/Users/shaik/Downloads/pim system/.env" ./.env` | exit 0 (never print or commit this file) |
| DB + Prisma client | `npm run db:push` | exit 0, "in sync" / "pushed" message |
| Typecheck | `npm run typecheck` | exit 0 |
| Unit tests | `npm test` | all pass |
| DB integration tests (no WooCommerce needed) | `npx vitest run --project int packages/db` | all pass |
| All integration tests (needs Docker WooCommerce on :8088) | `npm run test:int` | all pass |

Environment: Windows + Git Bash. The worktree has no `node_modules` or `.env` at the start. Never run `prisma db push --force-reset` or any DB reset; Prisma refuses it from agents, and the tests do not need it.

## Scope

**In scope** (the only files you should modify or create):
- `packages/core/src/schemas.ts`
- `packages/core/src/schemas.test.ts`
- `packages/core/src/custom-fields.ts` (create)
- `packages/core/src/custom-fields.test.ts` (create)
- `packages/core/src/index.ts`
- `packages/db/src/repo.ts` (only `saveProduct` and `setVariations`)
- `packages/db/src/repo.int.test.ts` (create)
- `apps/web/src/app/(app)/products/actions.ts`
- `plans/README.md` (status row only)

**Out of scope** (do NOT touch):
- `packages/db/src/csv-import.ts`: it already calls `saveProduct`, so it inherits the new validation automatically.
- `saveAttribute` / `saveCategory` in `repo.ts`: changed by a later plan (002).
- `packages/woo/**`, `apps/web/src/app/(app)/products/product-form.tsx`, `variations-editor.tsx`, and any UI markup.
- `packages/db/prisma/schema.prisma`: no schema change.

## Git workflow

- Branch: `advisor/001-server-side-input-contracts`
- Commit per step. Message style: a one-line imperative summary, like the existing commit ("Initial PIM system: …"), e.g. `Validate custom field values against their definition`.
- Do NOT push or open a PR.

## Steps

### Step 0: Prepare the worktree

Run `npm install`. Copy `.env` with the command in the table; do not `cat` it. Then run `npm run db:push`, `npm run typecheck` and `npm test`.

**Verify**: `git check-ignore .env` prints `.env`. Typecheck exits 0. `npm test` reports `Tests  47 passed`.

### Step 1: Custom-field value validator in core

Create `packages/core/src/custom-fields.ts`:
```ts
/** Returns a user-facing error if `value` is not valid for the field definition, else null. "" (unset) is always valid. */
export function customFieldValueError(
  def: { label: string; type: string; options: string[] },
  value: string,
): string | null {
  const v = value.trim();
  if (v === "") return null;
  switch (def.type) {
    case "number":
      return /^-?\d+(\.\d+)?$/.test(v) ? null : `${def.label} must be a number`;
    case "boolean":
      return v === "yes" || v === "no" ? null : `${def.label} must be yes or no`;
    case "select":
      return def.options.includes(v) ? null : `${def.label} must be one of: ${def.options.join(", ")}`;
    default:
      return v.length <= 1000 ? null : `${def.label} must be at most 1000 characters`;
  }
}
```
Add `export * from "./custom-fields";` to `packages/core/src/index.ts`.

Create `packages/core/src/custom-fields.test.ts` (pattern: `schemas.test.ts`). It needs cases for:
- empty value is valid for every type;
- number accepts `"12"`, `"-1.5"` and rejects `"abc"`;
- boolean accepts `"yes"`/`"no"` and rejects `"true"`;
- select accepts a listed option and rejects an unlisted one;
- text rejects 1001 characters.

**Verify**: `npm test` → all pass (47 + your new tests).

### Step 2: Tighten the schemas

In `packages/core/src/schemas.ts`:

1. In `variationInput`, change `imageUrl` so it only accepts http(s):
   ```ts
   imageUrl: z.preprocess(emptyToNull, z.string().trim().url().refine((u) => /^https?:\/\//.test(u), "Must be an http(s) URL").nullable()).default(null),
   ```
2. Append to `variationInput` the same sale-price refine as `productInput`, with the same message and `path: ["salePrice"]`.
3. Add and export two new schemas:
   ```ts
   /** Relations sent by the product form (not covered by productInput). */
   export const productRelationsInput = z.object({
     attributes: z
       .array(
         z.object({
           attributeId: z.string().min(1),
           termIds: z.array(z.string().min(1)).default([]),
           visible: z.boolean().default(true),
           usedForVariations: z.boolean().default(false),
         }),
       )
       .default([]),
     childIds: z.array(z.string().min(1)).default([]),
     customFields: z.record(z.string(), z.string()).default({}),
   });

   /** Identity fields of a variation row sent by the variations editor. */
   export const variationRowRefs = z.object({
     id: z.string().min(1).nullable().default(null),
     termIds: z.array(z.string().min(1)).default([]),
   });
   ```

Add tests to `packages/core/src/schemas.test.ts`:
- `variationInput` rejects regular 10 / sale 12;
- `variationInput` rejects `imageUrl: "ftp://x"` and accepts `""` (as null);
- `productRelationsInput` fills defaults from `{}` and rejects `attributes: [{ attributeId: "" }]`;
- `variationRowRefs` rejects `termIds: [1]`.

**Verify**: `npm run typecheck` exits 0. `npm test` → all pass.

### Step 3: Enforce integrity in the repo

In `packages/db/src/repo.ts`:

1. `saveProduct`, inside `if (w.attributes) { ... }` and before `deleteMany`. For each `a` of `w.attributes`:
   - if the same `attributeId` appears twice, throw `new Error("The same attribute is listed twice")`;
   - load the attribute with `tx.attribute.findUnique({ where: { id: a.attributeId }, select: { name: true } })` and throw `new Error("Unknown attribute")` if it is null;
   - de-duplicate `a.termIds` and count `tx.attributeTerm.count({ where: { id: { in: ids }, attributeId: a.attributeId } })`. If the count differs, throw `` new Error(`Some selected terms do not belong to attribute "${attr.name}"`) ``.
2. `saveProduct`, inside `if (w.childIds) { ... }`, after computing `ids` and before `createMany`. If `ids.length`:
   - load `tx.product.findMany({ where: { id: { in: ids } }, select: { id: true, sku: true, type: true } })`;
   - if fewer rows than ids, throw `new Error("Some linked products no longer exist")`;
   - if any row has `type === "grouped"`, throw `` new Error(`A grouped product cannot contain grouped products (${skus})`) ``.
3. `saveProduct`, in the custom-fields loop, after computing `value` and only when `value !== ""`:
   ```ts
   const err = customFieldValueError({ label: def.label, type: def.type, options: JSON.parse(def.options) as string[] }, value);
   if (err) throw new Error(err);
   ```
   Import `customFieldValueError` from `@pim/core`.
4. `setVariations`: replace `findUniqueOrThrow({ where: { id: v.id } })` with:
   ```ts
   const prev = await tx.variation.findFirst({ where: { id: v.id, productId } });
   if (!prev) throw new Error(`Variation ${v.sku} does not belong to this product`);
   ```

Because everything runs inside `prisma.$transaction`, a throw rolls back all writes of that save.

**Verify**: `npm run typecheck` exits 0.

### Step 4: DB integration tests

Create `packages/db/src/repo.int.test.ts`. Copy the header pattern of `csv-import.int.test.ts`; use the prefix `` const R = `repo${Date.now().toString(36)}` `` and build products with `productInput.parse({...})` from `@pim/core`. Tests:
1. A `number` custom field (create the def with key `` `${R}_n`.toLowerCase() ``, which must match `^[a-z][a-z0-9_]{0,39}$`) rejects `"abc"`. `saveProduct` rejects with "must be a number", and no product with that SKU exists afterwards (rollback).
2. A `select` def with options `["A","B"]` rejects `"C"` and accepts `"A"`.
3. `setVariations(prisma, productA, [{ id: <variation id of product B>, sku: ..., termIds: [] }])` rejects with "does not belong", and product B's variation is unchanged.
4. `saveProduct` with an attribute whose `termIds` contains a term of a different attribute rejects with "do not belong".
5. A grouped product whose `childIds` include another grouped product rejects.

**Verify**: `npx vitest run --project int packages/db` → all pass, including 5 new tests.

### Step 5: Validate at the action boundary

In `apps/web/src/app/(app)/products/actions.ts`:

1. Add a helper:
   ```ts
   function readJson(form: FormData): unknown {
     try { return JSON.parse(String(form.get("payload") ?? "")); } catch { return null; }
   }
   ```
2. `saveProductAction`:
   - set `const payload = readJson(form) as ProductFormPayload | null;` and if `!payload || typeof payload !== "object"`, return `{ errors: {}, message: "The form could not be read. Reload the page and try again." }`;
   - after `productInput`, run `const rel = productRelationsInput.safeParse(payload);` and on failure return `{ errors: issuesToErrors(rel.error.issues), message: "Please fix the highlighted fields." }`;
   - pass `rel.data.attributes.filter((a) => a.termIds.length > 0)`, `rel.data.childIds` and `rel.data.customFields` instead of the raw `payload.*`;
   - pass `typeof payload.id === "string" && payload.id ? payload.id : null` as the id.
3. `saveVariationsAction`:
   - `const rows = readJson(form);` and if `!Array.isArray(rows)`, return the same "could not be read" state;
   - for each row, also `variationRowRefs.safeParse(r)`; on failure, set `errors[`row${i}`]` the same way `variationInput` errors are set;
   - build writes from the parsed refs: `writes.push({ id: refs.data.id, ...parsed.data, termIds: refs.data.termIds })`.

Keep `ProductFormPayload` and `VariationRowPayload` exported and unchanged, because the client components import them.

**Verify**: `npm run typecheck` exits 0. `npm test` → all pass.

### Step 6: Full regression

**Verify**: `npm run test:int` → all pass. This needs WooCommerce at http://localhost:8088; if it is not running, report that instead of starting it.

## Test plan

- Unit: `custom-fields.test.ts` (new, ≥6 cases); `schemas.test.ts` (+4 cases).
- Integration (DB only): `repo.int.test.ts` (new, 5 cases) modeled on `csv-import.int.test.ts`.
- Regression: the full `npm test` and `npm run test:int` suites stay green. The existing CSV import test uses a `text` field `brand`, so it is unaffected.

## Done criteria

- [ ] `npm run typecheck` exits 0
- [ ] `npm test` exits 0, with the new tests in `custom-fields.test.ts` and `schemas.test.ts` passing
- [ ] `npx vitest run --project int packages/db` exits 0, with 5 new tests in `repo.int.test.ts`
- [ ] `npm run test:int` exits 0 (or reported as not run because WooCommerce is down)
- [ ] `grep -n "findUniqueOrThrow({ where: { id: v.id } })" packages/db/src/repo.ts` returns nothing
- [ ] `grep -n "payload.customFields\|payload.childIds\|payload.attributes" "apps/web/src/app/(app)/products/actions.ts"` returns nothing
- [ ] `git status` shows only in-scope files changed; `.env` is not staged

## STOP conditions

Stop and report back if:
- The code at the locations in "Current state" doesn't match the excerpts.
- Adding `.refine` to `variationInput` changes its type so that `npm run typecheck` fails somewhere outside the in-scope files.
- An existing test (unit or int) fails after your change and fixing it would mean changing an out-of-scope file or weakening an existing assertion.
- `npm run db:push` asks to reset or lose data.

## Maintenance notes

- Plan 002 changes `setVariations`/`saveAttribute` and the variations editor next. Keep the `productId` ownership check intact.
- CSV import (`csv-import.ts`, step 3 "Grouped links") writes `groupedChild` directly, bypassing the grouped-in-grouped check added here. That is acceptable for now; noted as a follow-up.
- Changing a custom field definition's type is not possible in the UI today. If that is added, existing values may become invalid, and the product will then refuse to save until they are fixed.
- Reviewer: check that every validation failure surfaces as a form message, never as a 500.
