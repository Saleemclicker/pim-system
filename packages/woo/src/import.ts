import { slugify } from "@pim/core";
import type { PrismaClient } from "@pim/db";
import { loggedClient, type SyncContext } from "./sync";

interface WCategory { id: number; name: string; slug: string; parent: number; description: string }
interface WAttribute { id: number; name: string; slug: string }
interface WTerm { id: number; name: string; slug: string; menu_order?: number }
interface WImage { id: number; src: string; alt: string }
interface WProductAttr { id: number; name: string; options: string[]; visible: boolean; variation: boolean }
interface WProduct {
  id: number; name: string; slug: string; type: string; status: string; sku: string;
  description: string; short_description: string; regular_price: string; sale_price: string;
  manage_stock: boolean | "parent"; stock_quantity: number | null; stock_status: string;
  weight: string; dimensions: { length: string; width: string; height: string };
  categories: { id: number }[]; images: WImage[]; attributes: WProductAttr[];
  grouped_products: number[]; meta_data: { key: string; value: unknown }[];
}
interface WVariation {
  id: number; sku: string; regular_price: string; sale_price: string;
  manage_stock: boolean | "parent"; stock_quantity: number | null; stock_status: string;
  weight: string; dimensions: { length: string; width: string; height: string };
  image: WImage | null; attributes: { id: number; name: string; option: string }[];
}

export interface ImportSummary {
  categories: number;
  attributes: number;
  terms: number;
  products: number;
  variations: number;
  skipped: string[];
}

const money = (v: string | undefined | null) => (v && v.trim() !== "" && !isNaN(Number(v)) ? Number(v).toFixed(2) : null);
const str = (v: string | undefined | null) => (v && v.trim() !== "" ? v : null);
const synced = () => ({ syncStatus: "synced", syncError: null });

/**
 * One-time (re-runnable) pull of the WooCommerce catalog into the PIM. Matches on wooId first,
 * then on slug/SKU, so it never creates duplicates. After this, the PIM is the source of truth.
 */
export async function importFromWoo(ctx: SyncContext): Promise<ImportSummary> {
  const { prisma } = ctx;
  const woo = loggedClient(ctx, "import", null, "Import from WooCommerce");
  const summary: ImportSummary = { categories: 0, attributes: 0, terms: 0, products: 0, variations: 0, skipped: [] };

  // 1. Categories (create all, then wire parents)
  const wcats = await woo.getAll<WCategory>("products/categories");
  const catIdByWoo = new Map<number, string>();
  for (const c of wcats) {
    if (c.slug === "uncategorized") continue;
    const existing =
      (await prisma.category.findUnique({ where: { wooId: c.id } })) ??
      (await prisma.category.findUnique({ where: { slug: c.slug } }));
    const data = { name: decode(c.name), slug: c.slug, description: c.description ?? "", wooId: c.id, ...synced() };
    const row = existing
      ? await prisma.category.update({ where: { id: existing.id }, data })
      : await prisma.category.create({ data });
    catIdByWoo.set(c.id, row.id);
    summary.categories++;
  }
  for (const c of wcats) {
    const id = catIdByWoo.get(c.id);
    if (id) await prisma.category.update({ where: { id }, data: { parentId: catIdByWoo.get(c.parent) ?? null } });
  }

  // 2. Global attributes + terms
  const attrByWoo = new Map<number, { id: string; terms: { id: string; name: string; slug: string }[] }>();
  for (const a of await woo.getAll<WAttribute>("products/attributes")) {
    const slug = a.slug.replace(/^pa_/, "");
    const existing =
      (await prisma.attribute.findUnique({ where: { wooId: a.id } })) ??
      (await prisma.attribute.findUnique({ where: { slug } }));
    const data = { name: a.name, slug, wooId: a.id, ...synced() };
    const attr = existing
      ? await prisma.attribute.update({ where: { id: existing.id }, data })
      : await prisma.attribute.create({ data });
    summary.attributes++;
    const terms: { id: string; name: string; slug: string }[] = [];
    for (const [i, t] of (await woo.getAll<WTerm>(`products/attributes/${a.id}/terms`)).entries()) {
      const term = await prisma.attributeTerm.upsert({
        where: { attributeId_slug: { attributeId: attr.id, slug: t.slug } },
        create: { attributeId: attr.id, name: decode(t.name), slug: t.slug, wooId: t.id, position: t.menu_order ?? i },
        update: { name: decode(t.name), wooId: t.id },
      });
      terms.push(term);
      summary.terms++;
    }
    attrByWoo.set(a.id, { id: attr.id, terms });
  }

  const findTerm = (attrWooId: number, option: string) => {
    const a = attrByWoo.get(attrWooId);
    return a?.terms.find((t) => t.name === option || t.slug === option || t.slug === slugify(option));
  };

  // 3. Products
  const productIdByWoo = new Map<number, string>();
  const groups: { pid: string; children: number[] }[] = [];
  for (const wp of await woo.getAll<WProduct>("products", { status: "any" })) {
    if (!["simple", "variable", "grouped"].includes(wp.type)) {
      summary.skipped.push(`${wp.name}: unsupported type "${wp.type}"`);
      continue;
    }
    const sku = wp.sku?.trim() || `WOO-${wp.id}`;
    const pid = await upsertProduct(prisma, wp, sku, catIdByWoo);
    productIdByWoo.set(wp.id, pid);
    summary.products++;

    // Attributes (global only; local "custom product attributes" have id 0)
    await prisma.productAttribute.deleteMany({ where: { productId: pid } });
    for (const [position, a] of wp.attributes.entries()) {
      const attr = attrByWoo.get(a.id);
      if (!a.id || !attr) {
        summary.skipped.push(`${sku}: local attribute "${a.name}" (only global attributes are managed)`);
        continue;
      }
      const termIds = a.options.map((o) => findTerm(a.id, o)?.id).filter((x): x is string => !!x);
      await prisma.productAttribute.create({
        data: {
          productId: pid, attributeId: attr.id, position, visible: a.visible,
          usedForVariations: wp.type === "variable" && a.variation,
          terms: { create: termIds.map((termId) => ({ termId })) },
        },
      });
    }

    // Custom fields from pim_* meta
    for (const m of wp.meta_data) {
      if (!m.key.startsWith("pim_") || m.key === "pim_id" || typeof m.value !== "string" || m.value === "") continue;
      const key = m.key.slice(4);
      const def = await prisma.customFieldDef.upsert({
        where: { key },
        create: { key, label: key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " ") },
        update: {},
      });
      await prisma.customFieldValue.upsert({
        where: { productId_fieldId: { productId: pid, fieldId: def.id } },
        create: { productId: pid, fieldId: def.id, value: m.value },
        update: { value: m.value },
      });
    }

    if (wp.type === "variable") {
      const wvars = await woo.getAll<WVariation>(`products/${wp.id}/variations`);
      for (const [position, wv] of wvars.entries()) {
        const vsku = wv.sku?.trim() || `${sku}-${wv.id}`;
        const existing =
          (await prisma.variation.findUnique({ where: { wooId: wv.id } })) ??
          (await prisma.variation.findUnique({ where: { sku: vsku } }));
        const manage = wv.manage_stock === true;
        const data = {
          productId: pid, sku: vsku, position, wooId: wv.id,
          regularPrice: money(wv.regular_price), salePrice: money(wv.sale_price),
          manageStock: manage, stockQuantity: manage ? wv.stock_quantity : null,
          stockStatus: wv.stock_status || "instock",
          weight: str(wv.weight), length: str(wv.dimensions?.length), width: str(wv.dimensions?.width),
          height: str(wv.dimensions?.height),
          imageUrl: wv.image?.src ?? null, imageWooId: wv.image?.id ?? null,
        };
        const v = existing
          ? await prisma.variation.update({ where: { id: existing.id }, data })
          : await prisma.variation.create({ data });
        await prisma.variationOption.deleteMany({ where: { variationId: v.id } });
        const termIds = wv.attributes.map((a) => findTerm(a.id, a.option)?.id).filter((x): x is string => !!x);
        if (termIds.length) {
          await prisma.variationOption.createMany({ data: termIds.map((termId) => ({ variationId: v.id, termId })) });
        }
        summary.variations++;
      }
    }
    if (wp.type === "grouped") groups.push({ pid, children: wp.grouped_products });
  }

  // 4. Grouped links (children may have been imported after their parent)
  for (const g of groups) {
    await prisma.groupedChild.deleteMany({ where: { parentId: g.pid } });
    const childIds = g.children.map((w) => productIdByWoo.get(w)).filter((x): x is string => !!x && x !== g.pid);
    if (childIds.length) {
      await prisma.groupedChild.createMany({ data: childIds.map((childId, position) => ({ parentId: g.pid, childId, position })) });
    }
  }

  return summary;
}

async function upsertProduct(prisma: PrismaClient, wp: WProduct, sku: string, catIdByWoo: Map<number, string>) {
  const manage = wp.manage_stock === true;
  const data = {
    type: wp.type,
    name: decode(wp.name),
    slug: wp.slug || slugify(wp.name),
    sku,
    status: ["draft", "publish", "private"].includes(wp.status) ? wp.status : "draft",
    description: wp.description ?? "",
    shortDescription: wp.short_description ?? "",
    regularPrice: wp.type === "simple" ? money(wp.regular_price) : null,
    salePrice: wp.type === "simple" ? money(wp.sale_price) : null,
    manageStock: manage,
    stockQuantity: manage ? wp.stock_quantity : null,
    stockStatus: wp.stock_status || "instock",
    weight: str(wp.weight),
    length: str(wp.dimensions?.length),
    width: str(wp.dimensions?.width),
    height: str(wp.dimensions?.height),
    wooId: wp.id,
    syncStatus: "synced",
    syncError: null,
    lastSyncedAt: new Date(),
  };
  const existing =
    (await prisma.product.findUnique({ where: { wooId: wp.id } })) ??
    (await prisma.product.findUnique({ where: { sku } }));
  const row = existing
    ? await prisma.product.update({ where: { id: existing.id }, data })
    : await prisma.product.create({ data });

  await prisma.productImage.deleteMany({ where: { productId: row.id } });
  if (wp.images.length) {
    await prisma.productImage.createMany({
      data: wp.images.map((img, position) => ({ productId: row.id, url: img.src, alt: img.alt ?? "", position, wooId: img.id })),
    });
  }
  await prisma.productCategory.deleteMany({ where: { productId: row.id } });
  const catIds = wp.categories.map((c) => catIdByWoo.get(c.id)).filter((x): x is string => !!x);
  if (catIds.length) {
    await prisma.productCategory.createMany({ data: catIds.map((categoryId) => ({ productId: row.id, categoryId })) });
  }
  return row.id;
}

/** WooCommerce returns names HTML-escaped ("Tops &amp; Tees"). */
function decode(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'");
}
