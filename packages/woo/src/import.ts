import { slugifyOrHash } from "@pim/core";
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
  /** Records that could not be imported (unsupported type, or an error that was rolled back), with the reason. */
  skipped: string[];
  /** Records left untouched because the PIM has changes that were never pushed (see ImportOptions). */
  keptLocal: string[];
}

export interface ImportOptions {
  /**
   * Default false: a record whose PIM copy is `pending`, `error` or `never` pushed holds edits that exist
   * only in the PIM, so import leaves it alone and lists it in `keptLocal`. Set true to overwrite them.
   */
  overwriteLocal?: boolean;
}

type Db = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;

const money = (v: string | undefined | null) => (v && v.trim() !== "" && !isNaN(Number(v)) ? Number(v).toFixed(2) : null);
const str = (v: string | undefined | null) => (v && v.trim() !== "" ? v : null);
const synced = () => ({ syncStatus: "synced", syncError: null });
const hasLocalEdits = (row: { syncStatus: string } | null) => !!row && row.syncStatus !== "synced";
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));
const TX = { timeout: 60_000, maxWait: 10_000 };

/**
 * Pull of the WooCommerce catalog into the PIM. Matches on wooId first, then on slug/SKU, so it never
 * creates duplicates. Every record is imported on its own: a failure rolls back just that record and is
 * reported in `skipped`, and everything else still imports. Records with unpushed PIM edits are kept
 * unless `overwriteLocal` is set. After this, the PIM is the source of truth.
 */
export async function importFromWoo(ctx: SyncContext, opts: ImportOptions = {}): Promise<ImportSummary> {
  const { prisma } = ctx;
  const woo = loggedClient(ctx, "import", null, "Import from WooCommerce");
  const overwrite = opts.overwriteLocal === true;
  const summary: ImportSummary = { categories: 0, attributes: 0, terms: 0, products: 0, variations: 0, skipped: [], keptLocal: [] };

  // 1. Categories (create all, then wire parents)
  const wcats = await woo.getAll<WCategory>("products/categories");
  const catIdByWoo = new Map<number, string>();
  const keptCats = new Set<string>();
  for (const c of wcats) {
    if (c.slug === "uncategorized") continue;
    try {
      const existing =
        (await prisma.category.findUnique({ where: { wooId: c.id } })) ??
        (await prisma.category.findUnique({ where: { slug: c.slug } }));
      if (existing && !overwrite && hasLocalEdits(existing)) {
        keptCats.add(existing.id);
        catIdByWoo.set(c.id, existing.id);
        summary.keptLocal.push(`category "${existing.name}"`);
        continue;
      }
      const data = { name: decode(c.name), slug: c.slug, description: c.description ?? "", wooId: c.id, ...synced() };
      const row = existing
        ? await prisma.category.update({ where: { id: existing.id }, data })
        : await prisma.category.create({ data });
      catIdByWoo.set(c.id, row.id);
      summary.categories++;
    } catch (e) {
      summary.skipped.push(`category "${c.name}": ${reason(e)}`);
    }
  }
  for (const c of wcats) {
    const id = catIdByWoo.get(c.id);
    if (!id || keptCats.has(id)) continue;
    try {
      await prisma.category.update({ where: { id }, data: { parentId: catIdByWoo.get(c.parent) ?? null } });
    } catch (e) {
      summary.skipped.push(`category "${c.name}" parent: ${reason(e)}`);
    }
  }

  // 2. Global attributes + terms
  const attrByWoo = new Map<number, { id: string; terms: { id: string; name: string; slug: string }[] }>();
  for (const a of await woo.getAll<WAttribute>("products/attributes")) {
    try {
      const slug = a.slug.replace(/^pa_/, "");
      const existing =
        (await prisma.attribute.findUnique({ where: { wooId: a.id } })) ??
        (await prisma.attribute.findUnique({ where: { slug } }));
      if (existing && !overwrite && hasLocalEdits(existing)) {
        const terms = await prisma.attributeTerm.findMany({ where: { attributeId: existing.id } });
        attrByWoo.set(a.id, { id: existing.id, terms });
        summary.keptLocal.push(`attribute "${existing.name}"`);
        continue;
      }
      const remoteTerms = await woo.getAll<WTerm>(`products/attributes/${a.id}/terms`);
      const attr = await prisma.$transaction(async (tx) => {
        const data = { name: decode(a.name), slug, wooId: a.id, ...synced() };
        const row = existing
          ? await tx.attribute.update({ where: { id: existing.id }, data })
          : await tx.attribute.create({ data });
        const terms: { id: string; name: string; slug: string }[] = [];
        for (const [i, t] of remoteTerms.entries()) {
          terms.push(
            await tx.attributeTerm.upsert({
              where: { attributeId_slug: { attributeId: row.id, slug: t.slug } },
              create: { attributeId: row.id, name: decode(t.name), slug: t.slug, wooId: t.id, position: t.menu_order ?? i },
              update: { name: decode(t.name), wooId: t.id },
            }),
          );
        }
        return { id: row.id, terms };
      }, TX);
      attrByWoo.set(a.id, attr);
      summary.attributes++;
      summary.terms += attr.terms.length;
    } catch (e) {
      summary.skipped.push(`attribute "${a.name}": ${reason(e)}`);
    }
  }

  const findTerm = (attrWooId: number, option: string) => {
    const a = attrByWoo.get(attrWooId);
    return a?.terms.find((t) => t.name === option || t.slug === option || t.slug === slugifyOrHash(option));
  };

  // 3. Products (each one fetched first, then written in a single transaction)
  const productIdByWoo = new Map<number, string>();
  const groups: { pid: string; children: number[] }[] = [];
  for (const wp of await woo.getAll<WProduct>("products", { status: "any" })) {
    if (!["simple", "variable", "grouped"].includes(wp.type)) {
      summary.skipped.push(`${wp.name}: unsupported type "${wp.type}"`);
      continue;
    }
    const sku = wp.sku?.trim() || `WOO-${wp.id}`;
    try {
      const existing =
        (await prisma.product.findUnique({ where: { wooId: wp.id } })) ?? (await prisma.product.findUnique({ where: { sku } }));
      if (existing && !overwrite && hasLocalEdits(existing)) {
        productIdByWoo.set(wp.id, existing.id);
        summary.keptLocal.push(`product ${existing.sku}`);
        continue;
      }
      const wvars = wp.type === "variable" ? await woo.getAll<WVariation>(`products/${wp.id}/variations`) : [];

      const result = await prisma.$transaction(async (tx) => {
        const pid = await upsertProduct(tx, wp, sku, catIdByWoo, existing?.id ?? null);
        const notes: string[] = [];

        // Attributes (global only; local "custom product attributes" have id 0)
        await tx.productAttribute.deleteMany({ where: { productId: pid } });
        for (const [position, a] of (wp.attributes ?? []).entries()) {
          const attr = attrByWoo.get(a.id);
          if (!a.id || !attr) {
            notes.push(`${sku}: local attribute "${a.name}" (only global attributes are managed)`);
            continue;
          }
          const termIds = [...new Set(a.options.map((o) => findTerm(a.id, o)?.id).filter((x): x is string => !!x))];
          await tx.productAttribute.create({
            data: {
              productId: pid, attributeId: attr.id, position, visible: a.visible,
              usedForVariations: wp.type === "variable" && a.variation,
              terms: { create: termIds.map((termId) => ({ termId })) },
            },
          });
        }

        // Custom fields from pim_* meta
        for (const m of wp.meta_data ?? []) {
          if (!m.key.startsWith("pim_") || m.key === "pim_id" || typeof m.value !== "string" || m.value === "") continue;
          const key = m.key.slice(4);
          const def = await tx.customFieldDef.upsert({
            where: { key },
            create: { key, label: key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " ") },
            update: {},
          });
          await tx.customFieldValue.upsert({
            where: { productId_fieldId: { productId: pid, fieldId: def.id } },
            create: { productId: pid, fieldId: def.id, value: m.value },
            update: { value: m.value },
          });
        }

        for (const [position, wv] of wvars.entries()) {
          const vsku = wv.sku?.trim() || `${sku}-${wv.id}`;
          const existingVar =
            (await tx.variation.findUnique({ where: { wooId: wv.id } })) ?? (await tx.variation.findUnique({ where: { sku: vsku } }));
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
          const v = existingVar
            ? await tx.variation.update({ where: { id: existingVar.id }, data })
            : await tx.variation.create({ data });
          await tx.variationOption.deleteMany({ where: { variationId: v.id } });
          const termIds = [...new Set(wv.attributes.map((a) => findTerm(a.id, a.option)?.id).filter((x): x is string => !!x))];
          if (termIds.length) {
            await tx.variationOption.createMany({ data: termIds.map((termId) => ({ variationId: v.id, termId })) });
          }
        }
        return { pid, notes, variations: wvars.length };
      }, TX);

      productIdByWoo.set(wp.id, result.pid);
      summary.products++;
      summary.variations += result.variations;
      summary.skipped.push(...result.notes);
      if (wp.type === "grouped") groups.push({ pid: result.pid, children: wp.grouped_products ?? [] });
    } catch (e) {
      summary.skipped.push(`${sku}: ${reason(e)}`);
    }
  }

  // 4. Grouped links (children may have been imported after their parent)
  for (const g of groups) {
    try {
      const childIds = [
        ...new Set(g.children.map((w) => productIdByWoo.get(w)).filter((x): x is string => !!x && x !== g.pid)),
      ];
      await prisma.$transaction([
        prisma.groupedChild.deleteMany({ where: { parentId: g.pid } }),
        prisma.groupedChild.createMany({ data: childIds.map((childId, position) => ({ parentId: g.pid, childId, position })) }),
      ]);
    } catch (e) {
      summary.skipped.push(`grouped product links: ${reason(e)}`);
    }
  }

  return summary;
}

async function upsertProduct(tx: Db, wp: WProduct, sku: string, catIdByWoo: Map<number, string>, existingId: string | null) {
  const manage = wp.manage_stock === true;
  const data = {
    type: wp.type,
    name: decode(wp.name),
    slug: wp.slug || slugifyOrHash(wp.name),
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
  const row = existingId
    ? await tx.product.update({ where: { id: existingId }, data })
    : await tx.product.create({ data });

  await tx.productImage.deleteMany({ where: { productId: row.id } });
  const images = wp.images ?? [];
  if (images.length) {
    await tx.productImage.createMany({
      data: images.map((img, position) => ({ productId: row.id, url: img.src, alt: img.alt ?? "", position, wooId: img.id })),
    });
  }
  await tx.productCategory.deleteMany({ where: { productId: row.id } });
  const catIds = [...new Set((wp.categories ?? []).map((c) => catIdByWoo.get(c.id)).filter((x): x is string => !!x))];
  if (catIds.length) {
    await tx.productCategory.createMany({ data: catIds.map((categoryId) => ({ productId: row.id, categoryId })) });
  }
  return row.id;
}

/** WooCommerce returns names HTML-escaped ("Tops &amp; Tees"). `&amp;` goes last so "&amp;lt;" stays "&lt;". */
function decode(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, "&");
}
