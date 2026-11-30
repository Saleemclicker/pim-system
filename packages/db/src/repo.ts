import type { PrismaClient } from "@prisma/client";
import { customFieldValueError, type ProductInput, type StockStatus } from "@pim/core";

/** Product write model: validated scalar input + relations by id. */
export interface ProductWrite extends ProductInput {
  attributes?: { attributeId: string; termIds: string[]; visible?: boolean; usedForVariations?: boolean }[];
  childIds?: string[];
  /** custom field key → value (unknown keys are ignored; empty values remove the value) */
  customFields?: Record<string, string>;
}

export interface VariationWrite {
  id?: string | null;
  sku: string;
  regularPrice?: string | null;
  salePrice?: string | null;
  manageStock?: boolean;
  stockQuantity?: number | null;
  stockStatus?: StockStatus;
  imageUrl?: string | null;
  termIds: string[];
}

/** Creates or updates a product with all its relations; marks it `pending` sync. Returns the id. */
export async function saveProduct(prisma: PrismaClient, id: string | null, w: ProductWrite): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const scalars = {
      type: w.type,
      name: w.name,
      slug: w.slug,
      sku: w.sku,
      status: w.status,
      description: w.description,
      shortDescription: w.shortDescription,
      regularPrice: w.type === "simple" ? w.regularPrice : null,
      salePrice: w.type === "simple" ? w.salePrice : null,
      manageStock: w.manageStock,
      stockQuantity: w.manageStock ? w.stockQuantity : null,
      stockStatus: w.stockStatus,
      weight: w.weight,
      length: w.length,
      width: w.width,
      height: w.height,
      syncStatus: "pending",
    };
    const product = id
      ? await tx.product.update({ where: { id }, data: scalars })
      : await tx.product.create({ data: scalars });
    const pid = product.id;

    // Images: keep the WooCommerce media id for URLs that did not change.
    const oldImages = await tx.productImage.findMany({ where: { productId: pid } });
    const wooIdByUrl = new Map(oldImages.map((i) => [i.url, i.wooId]));
    await tx.productImage.deleteMany({ where: { productId: pid } });
    if (w.images.length) {
      await tx.productImage.createMany({
        data: w.images.map((img, position) => ({
          productId: pid,
          url: img.url,
          alt: img.alt,
          position,
          wooId: wooIdByUrl.get(img.url) ?? null,
        })),
      });
    }

    await tx.productCategory.deleteMany({ where: { productId: pid } });
    if (w.categoryIds.length) {
      await tx.productCategory.createMany({
        data: [...new Set(w.categoryIds)].map((categoryId) => ({ productId: pid, categoryId })),
      });
    }

    if (w.attributes) {
      const seenAttrs = new Set<string>();
      for (const a of w.attributes) {
        if (seenAttrs.has(a.attributeId)) throw new Error("The same attribute is listed twice");
        seenAttrs.add(a.attributeId);
        const attr = await tx.attribute.findUnique({ where: { id: a.attributeId }, select: { name: true } });
        if (!attr) throw new Error("Unknown attribute");
        const termIds = [...new Set(a.termIds)];
        const count = await tx.attributeTerm.count({ where: { id: { in: termIds }, attributeId: a.attributeId } });
        if (count !== termIds.length) throw new Error(`Some selected terms do not belong to attribute "${attr.name}"`);
      }
      await tx.productAttribute.deleteMany({ where: { productId: pid } });
      for (const [position, a] of w.attributes.entries()) {
        await tx.productAttribute.create({
          data: {
            productId: pid,
            attributeId: a.attributeId,
            position,
            visible: a.visible ?? true,
            usedForVariations: w.type === "variable" && (a.usedForVariations ?? false),
            terms: { create: [...new Set(a.termIds)].map((termId) => ({ termId })) },
          },
        });
      }
    }

    if (w.type === "grouped") {
      const parents = await tx.groupedChild.findMany({
        where: { childId: pid },
        select: { parent: { select: { sku: true } } },
      });
      if (parents.length) {
        throw new Error(
          `This product is listed in grouped product(s) ${parents.map((p) => p.parent.sku).join(", ")}, so it cannot become a grouped product itself`,
        );
      }
    }

    if (w.childIds) {
      await tx.groupedChild.deleteMany({ where: { parentId: pid } });
      const ids = [...new Set(w.childIds)].filter((c) => c !== pid);
      if (ids.length) {
        const kids = await tx.product.findMany({ where: { id: { in: ids } }, select: { id: true, sku: true, type: true } });
        if (kids.length < ids.length) throw new Error("Some linked products no longer exist");
        const grouped = kids.filter((k) => k.type === "grouped");
        if (grouped.length) {
          throw new Error(`A grouped product cannot contain grouped products (${grouped.map((k) => k.sku).join(", ")})`);
        }
        await tx.groupedChild.createMany({
          data: ids.map((childId, position) => ({ parentId: pid, childId, position })),
        });
      }
    }

    if (w.customFields) {
      const defs = await tx.customFieldDef.findMany();
      for (const def of defs) {
        if (!(def.key in w.customFields)) continue;
        const value = w.customFields[def.key]!.trim();
        if (value === "") {
          await tx.customFieldValue.deleteMany({ where: { productId: pid, fieldId: def.id } });
        } else {
          const err = customFieldValueError(
            { label: def.label, type: def.type, options: JSON.parse(def.options) as string[] },
            value,
          );
          if (err) throw new Error(err);
          await tx.customFieldValue.upsert({
            where: { productId_fieldId: { productId: pid, fieldId: def.id } },
            create: { productId: pid, fieldId: def.id, value },
            update: { value },
          });
        }
      }
    }

    if (w.type !== "variable") await tx.variation.deleteMany({ where: { productId: pid } });
    return pid;
  });
}

/** Replaces the product's variation set (update by id, create new, delete missing). */
export async function setVariations(prisma: PrismaClient, productId: string, vs: VariationWrite[]) {
  await prisma.$transaction(async (tx) => {
    const keepIds = vs.map((v) => v.id).filter((x): x is string => !!x);
    await tx.variation.deleteMany({ where: { productId, id: { notIn: keepIds } } });
    for (const [position, v] of vs.entries()) {
      const data = {
        sku: v.sku,
        regularPrice: v.regularPrice ?? null,
        salePrice: v.salePrice ?? null,
        manageStock: v.manageStock ?? false,
        stockQuantity: v.manageStock ? v.stockQuantity ?? null : null,
        stockStatus: v.stockStatus ?? "instock",
        imageUrl: v.imageUrl ?? null,
        position,
      };
      if (v.id) {
        const prev = await tx.variation.findFirst({ where: { id: v.id, productId } });
        if (!prev) throw new Error(`Variation ${v.sku} does not belong to this product`);
        await tx.variation.update({
          where: { id: v.id },
          data: { ...data, imageWooId: prev.imageUrl === data.imageUrl ? prev.imageWooId : null },
        });
        await tx.variationOption.deleteMany({ where: { variationId: v.id } });
        await tx.variationOption.createMany({ data: v.termIds.map((termId) => ({ variationId: v.id!, termId })) });
      } else {
        await tx.variation.create({
          data: { ...data, productId, options: { create: v.termIds.map((termId) => ({ termId })) } },
        });
      }
    }
    await tx.product.update({ where: { id: productId }, data: { syncStatus: "pending" } });
  });
}

export async function saveCategory(
  prisma: PrismaClient,
  id: string | null,
  c: { name: string; slug: string; description: string; parentId: string | null },
) {
  if (id && c.parentId) {
    // prevent cycles: the new parent must not be a descendant of this category
    let cur: string | null = c.parentId;
    while (cur) {
      if (cur === id) throw new Error("A category cannot be moved under itself or its descendants");
      cur = (await prisma.category.findUnique({ where: { id: cur }, select: { parentId: true } }))?.parentId ?? null;
    }
  }
  const data = { ...c, syncStatus: "pending" };
  return id ? prisma.category.update({ where: { id }, data }) : prisma.category.create({ data });
}

/** Thrown by saveAttribute when terms that products still use would be deleted without confirmation. */
export class TermsInUseError extends Error {
  constructor(public readonly terms: { name: string; products: number }[]) {
    super(
      `Terms still in use: ${terms.map((t) => `"${t.name}" (${t.products} product${t.products === 1 ? "" : "s"})`).join(", ")}. ` +
        `Removing them strips the option from those products and their variations. Confirm to remove them anyway.`,
    );
    this.name = "TermsInUseError";
  }
}

export interface AttributeTermWrite {
  name: string;
  slug: string;
  /** Slug of an existing term this one replaces: the row is renamed in place, so products and variations keep it. */
  renameFrom?: string;
}

/**
 * Creates/updates an attribute and sets its terms (order = position). Terms are matched by slug.
 * A term with `renameFrom` is renamed in place. Terms missing from the list are deleted, but if
 * products still use them the save is refused unless `removeInUse` is set.
 */
export async function saveAttribute(
  prisma: PrismaClient,
  id: string | null,
  a: { name: string; slug: string; terms?: AttributeTermWrite[] },
  opts: { removeInUse?: boolean } = {},
) {
  return prisma.$transaction(async (tx) => {
    const attr = id
      ? await tx.attribute.update({ where: { id }, data: { name: a.name, slug: a.slug, syncStatus: "pending" } })
      : await tx.attribute.create({ data: { name: a.name, slug: a.slug, syncStatus: "pending" } });
    if (a.terms) {
      const usersOf = async (termIds: string[]) => {
        const viaProduct = await tx.productAttributeTerm.findMany({
          where: { termId: { in: termIds } },
          select: { termId: true, productAttribute: { select: { productId: true } } },
        });
        const viaVariation = await tx.variationOption.findMany({
          where: { termId: { in: termIds } },
          select: { termId: true, variation: { select: { productId: true } } },
        });
        const byTerm = new Map<string, Set<string>>();
        const add = (termId: string, productId: string) => byTerm.set(termId, (byTerm.get(termId) ?? new Set()).add(productId));
        viaProduct.forEach((x) => add(x.termId, x.productAttribute.productId));
        viaVariation.forEach((x) => add(x.termId, x.variation.productId));
        return byTerm;
      };
      const markPending = (productIds: string[]) =>
        productIds.length
          ? tx.product.updateMany({ where: { id: { in: productIds }, syncStatus: "synced" }, data: { syncStatus: "pending" } })
          : Promise.resolve();

      // Renames first, in place, so the term row (and everything that references it) survives.
      for (const t of a.terms) {
        if (!t.renameFrom || t.renameFrom === t.slug) continue;
        const old = await tx.attributeTerm.findUnique({ where: { attributeId_slug: { attributeId: attr.id, slug: t.renameFrom } } });
        const clash = await tx.attributeTerm.findUnique({ where: { attributeId_slug: { attributeId: attr.id, slug: t.slug } } });
        if (!old) continue;
        if (clash) throw new Error(`Cannot rename "${old.name}" to "${t.name}": a term with that name already exists`);
        await tx.attributeTerm.update({ where: { id: old.id }, data: { name: t.name, slug: t.slug } });
        const users = await usersOf([old.id]);
        await markPending([...(users.get(old.id) ?? [])]);
      }

      const slugs = a.terms.map((t) => t.slug);
      const removed = await tx.attributeTerm.findMany({
        where: { attributeId: attr.id, slug: { notIn: slugs } },
        select: { id: true, name: true },
      });
      if (removed.length) {
        const users = await usersOf(removed.map((t) => t.id));
        const inUse = removed.filter((t) => users.get(t.id)?.size);
        if (inUse.length && !opts.removeInUse) {
          throw new TermsInUseError(inUse.map((t) => ({ name: t.name, products: users.get(t.id)!.size })));
        }
        await markPending([...new Set([...users.values()].flatMap((s) => [...s]))]);
      }
      await tx.attributeTerm.deleteMany({ where: { attributeId: attr.id, slug: { notIn: slugs } } });
      for (const [position, t] of a.terms.entries()) {
        await tx.attributeTerm.upsert({
          where: { attributeId_slug: { attributeId: attr.id, slug: t.slug } },
          create: { attributeId: attr.id, name: t.name, slug: t.slug, position },
          update: { name: t.name, position },
        });
      }
    }
    return tx.attribute.findUniqueOrThrow({ where: { id: attr.id }, include: { terms: { orderBy: { position: "asc" } } } });
  });
}