import { cartesian, productInput, slugify } from "@pim/core";
import { saveAttribute, saveCategory, saveProduct, setVariations, type PrismaClient } from "@pim/db";
import { syncProduct, type SyncContext, type SyncResult } from "./sync";

export interface CatalogSpec {
  customFields: { key: string; label: string }[];
  /** Parents must be listed before their children. */
  categories: { key: string; name: string; slug: string; parent?: string }[];
  attributes: { key: string; name: string; slug: string; terms: string[] }[];
  /** Listed in push order: grouped products after their children. */
  products: CatalogProductSpec[];
}

export interface CatalogProductSpec {
  key: string;
  /** Raw productInput fields (validated with productInput), without categoryIds. */
  fields: Record<string, unknown> & { sku: string; type: "simple" | "variable" | "grouped" };
  categories?: string[];
  customFields?: Record<string, string>;
  /** Variable products: attribute keys used for variations (all terms selected), in SKU order. */
  variationAttributes?: string[];
  /** Variable products: regular price of a variation, given its term slugs in variationAttributes order. */
  variationPrice?: (termSlugs: string[]) => string;
  /** Grouped products: keys of the linked products. */
  children?: string[];
}

interface TermRef {
  id: string;
  slug: string;
}

export interface VariationWrite {
  id: string | null;
  sku: string;
  regularPrice: string | null;
  termIds: string[];
}

/** Pure: one variation write per combination of terms (first attribute is the outer loop). */
export function variationWrites(
  productSku: string,
  termLists: TermRef[][],
  existingByKey: Map<string, string>,
  variationPrice?: (termSlugs: string[]) => string,
): VariationWrite[] {
  return cartesian(termLists).map((combo) => ({
    id: existingByKey.get(combo.map((t) => t.id).sort().join("&")) ?? null,
    sku: `${productSku}-${combo.map((t) => t.slug.toUpperCase()).join("-")}`,
    regularPrice: variationPrice?.(combo.map((t) => t.slug)) ?? null,
    termIds: combo.map((t) => t.id),
  }));
}

/** Idempotently upserts the catalog (keyed by slug / sku) into the PIM. Does not touch WooCommerce. */
export async function seedCatalog(prisma: PrismaClient, spec: CatalogSpec): Promise<{ ids: Record<string, string> }> {
  for (const f of spec.customFields) {
    await prisma.customFieldDef.upsert({
      where: { key: f.key },
      create: { key: f.key, label: f.label },
      update: {},
    });
  }

  const categoryIds: Record<string, string> = {};
  for (const c of spec.categories) {
    let parentId: string | null = null;
    if (c.parent) {
      parentId = categoryIds[c.parent] ?? null;
      if (!parentId) throw new Error(`Unknown parent category ${c.parent}`);
    }
    const existing = await prisma.category.findUnique({ where: { slug: c.slug } });
    const saved = await saveCategory(prisma, existing?.id ?? null, {
      name: c.name,
      slug: c.slug,
      description: "",
      parentId,
    });
    categoryIds[c.key] = saved.id;
  }

  const attrs: Record<string, Awaited<ReturnType<typeof saveAttribute>>> = {};
  for (const a of spec.attributes) {
    const existing = await prisma.attribute.findUnique({ where: { slug: a.slug } });
    attrs[a.key] = await saveAttribute(prisma, existing?.id ?? null, {
      name: a.name,
      slug: a.slug,
      terms: a.terms.map((t) => ({ name: t, slug: slugify(t) })),
    });
  }

  const ids: Record<string, string> = {};
  for (const p of spec.products) {
    const catIds = (p.categories ?? []).map((k) => {
      const id = categoryIds[k];
      if (!id) throw new Error(`Unknown category ${k} on product ${p.key}`);
      return id;
    });
    const extra: Record<string, unknown> = {};
    if (p.customFields) extra.customFields = p.customFields;
    const varAttrs = (p.variationAttributes ?? []).map((k) => {
      const attr = attrs[k];
      if (!attr) throw new Error(`Unknown attribute ${k} on product ${p.key}`);
      return attr;
    });
    if (p.fields.type === "variable") {
      extra.attributes = varAttrs.map((attr) => ({
        attributeId: attr.id,
        termIds: attr.terms.map((t) => t.id),
        usedForVariations: true,
      }));
    }
    if (p.fields.type === "grouped") {
      extra.childIds = (p.children ?? []).map((k) => {
        const id = ids[k];
        if (!id) throw new Error(`Unknown child product ${k} on product ${p.key}`);
        return id;
      });
    }

    const existing = await prisma.product.findUnique({ where: { sku: p.fields.sku } });
    const productId = await saveProduct(prisma, existing?.id ?? null, {
      ...productInput.parse({ ...p.fields, categoryIds: catIds }),
      ...extra,
    });
    ids[p.key] = productId;

    if (p.fields.type === "variable") {
      const existingVars = await prisma.variation.findMany({ where: { productId }, include: { options: true } });
      const byKey = new Map(existingVars.map((v) => [v.options.map((o) => o.termId).sort().join("&"), v.id]));
      await setVariations(
        prisma,
        productId,
        variationWrites(p.fields.sku, varAttrs.map((a) => a.terms), byKey, p.variationPrice),
      );
    }
  }
  return { ids };
}

/** Pushes the seeded products in spec order. Never throws (syncProduct records errors on the product). */
export async function syncSeededCatalog(
  ctx: SyncContext,
  spec: CatalogSpec,
  seeded: { ids: Record<string, string> },
): Promise<Record<string, SyncResult>> {
  const results: Record<string, SyncResult> = {};
  for (const p of spec.products) {
    results[p.key] = await syncProduct(ctx, seeded.ids[p.key]!);
  }
  return results;
}
