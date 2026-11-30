import {
  deleteAttributeRemote,
  deleteCategoryRemote,
  deleteProductRemote,
  syncAttribute,
  syncCategory,
  syncProduct,
  type SyncContext,
  type SyncResult,
} from "./sync";

/**
 * Catalog-change module: "persist a change, push what it affects, cascade to dependents".
 * Server actions call these instead of re-implementing the order and the cascade rules (ADR 0003, 0006).
 * None of them throws for a WooCommerce failure; they return it so the caller can show it.
 */
export type RemovalResult = { ok: true } | { ok: false; error: string };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Grouped products that list `childId` read differently once it changes, so flag them for the next push. */
export async function markGroupedParentsPending(ctx: SyncContext, childId: string): Promise<string[]> {
  const links = await ctx.prisma.groupedChild.findMany({ where: { childId }, select: { parentId: true } });
  const parentIds = links.map((l) => l.parentId);
  if (parentIds.length) {
    await ctx.prisma.product.updateMany({
      where: { id: { in: parentIds }, syncStatus: "synced" },
      data: { syncStatus: "pending" },
    });
  }
  return parentIds;
}

/** After a product (or its variations) was saved: push it, then flag the grouped products that include it. */
export async function pushProductChange(ctx: SyncContext, productId: string): Promise<SyncResult> {
  const result = await syncProduct(ctx, productId);
  await markGroupedParentsPending(ctx, productId);
  return result;
}

/** Deletes a product in WooCommerce (trash, ADR 0006), then locally, then re-pushes the grouped products that listed it. */
export async function removeProduct(ctx: SyncContext, productId: string): Promise<RemovalResult> {
  const p = await ctx.prisma.product.findUnique({ where: { id: productId } });
  if (!p) return { ok: true };
  try {
    await deleteProductRemote(ctx, p);
  } catch (e) {
    return { ok: false, error: `Could not delete in WooCommerce: ${message(e)}` };
  }
  const parents = await ctx.prisma.groupedChild.findMany({ where: { childId: productId }, select: { parentId: true } });
  await ctx.prisma.product.delete({ where: { id: productId } });
  for (const { parentId } of parents) await syncProduct(ctx, parentId);
  return { ok: true };
}

/** Deletes a category remotely, moves its children up one level, and re-pushes them under the new parent. */
export async function removeCategory(ctx: SyncContext, categoryId: string): Promise<RemovalResult> {
  const cat = await ctx.prisma.category.findUnique({ where: { id: categoryId } });
  if (!cat) return { ok: true };
  try {
    await deleteCategoryRemote(ctx, cat);
  } catch (e) {
    return { ok: false, error: `WooCommerce: ${message(e)}` };
  }
  await ctx.prisma.category.updateMany({ where: { parentId: categoryId }, data: { parentId: cat.parentId, syncStatus: "pending" } });
  await ctx.prisma.category.delete({ where: { id: categoryId } });
  for (const c of await ctx.prisma.category.findMany({ where: { parentId: cat.parentId, syncStatus: "pending" } })) {
    await syncCategory(ctx, c.id).catch(() => {});
  }
  return { ok: true };
}

/** Deletes an attribute remotely and locally. Refused while products still use it. */
export async function removeAttribute(ctx: SyncContext, attributeId: string): Promise<RemovalResult> {
  const attr = await ctx.prisma.attribute.findUnique({ where: { id: attributeId } });
  if (!attr) return { ok: true };
  const used = await ctx.prisma.productAttribute.count({ where: { attributeId } });
  if (used > 0) return { ok: false, error: `"${attr.name}" is used by ${used} product(s). Remove it from them first.` };
  try {
    await deleteAttributeRemote(ctx, attr);
  } catch (e) {
    return { ok: false, error: `WooCommerce: ${message(e)}` };
  }
  await ctx.prisma.attribute.delete({ where: { id: attributeId } });
  return { ok: true };
}

/** Pushes a category/attribute after a save. A failure is recorded on the record itself, so it is swallowed here. */
export async function pushCategoryChange(ctx: SyncContext, categoryId: string) {
  await syncCategory(ctx, categoryId).catch(() => {});
}
export async function pushAttributeChange(ctx: SyncContext, attributeId: string) {
  await syncAttribute(ctx, attributeId).catch(() => {});
}
