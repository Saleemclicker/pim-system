import type { PrismaClient } from "@prisma/client";
import { productInput, slugifyOrHash, STOCK_STATUSES, type ParsedCsvRow, type Product } from "@pim/core";
import { loadProduct } from "./mapping";
import { saveProduct, setVariations, type VariationWrite } from "./repo";

export interface CsvImportResult {
  created: number;
  updated: number;
  errors: { sku: string; message: string }[];
  /** Products whose data changed (to be pushed to WooCommerce). */
  productIds: string[];
}

const message = (e: unknown) => {
  if (e && typeof e === "object" && "issues" in e && Array.isArray((e as { issues: unknown[] }).issues)) {
    return (e as { issues: { path: (string | number)[]; message: string }[] }).issues
      .map((i) => `${i.path.join(".") || "row"}: ${i.message}`)
      .join("; ");
  }
  return e instanceof Error ? e.message : String(e);
};

async function uniqueSlug(prisma: PrismaClient, base: string) {
  const root = base || "category";
  let slug = root;
  for (let i = 2; await prisma.category.findUnique({ where: { slug } }); i++) slug = `${root}-${i}`;
  return slug;
}

/** "A > B > C" → id of C, creating missing categories along the path. */
async function resolveCategoryPath(prisma: PrismaClient, path: string, cache: Map<string, string>) {
  if (cache.has(path)) return cache.get(path)!;
  let parentId: string | null = null;
  for (const name of path.split(">").map((s) => s.trim()).filter(Boolean)) {
    const found: { id: string } | null = await prisma.category.findFirst({ where: { name, parentId } });
    parentId = found
      ? found.id
      : (await prisma.category.create({ data: { name, slug: await uniqueSlug(prisma, slugifyOrHash(name)), parentId, syncStatus: "pending" } })).id;
  }
  cache.set(path, parentId!);
  return parentId!;
}

/** Finds an attribute by name/slug (creating it) and returns term ids for the values (creating terms). */
async function resolveAttribute(prisma: PrismaClient, name: string, values: string[]) {
  const slug = slugifyOrHash(name).slice(0, 28);
  let attr =
    (await prisma.attribute.findFirst({ where: { name } })) ?? (await prisma.attribute.findUnique({ where: { slug } }));
  attr ??= await prisma.attribute.create({ data: { name, slug, syncStatus: "pending" } });
  const termIds: string[] = [];
  for (const value of values) {
    const tslug = slugifyOrHash(value);
    const existing =
      (await prisma.attributeTerm.findFirst({ where: { attributeId: attr.id, name: value } })) ??
      (await prisma.attributeTerm.findUnique({ where: { attributeId_slug: { attributeId: attr.id, slug: tslug } } }));
    if (existing) {
      termIds.push(existing.id);
    } else {
      const position = await prisma.attributeTerm.count({ where: { attributeId: attr.id } });
      const t = await prisma.attributeTerm.create({ data: { attributeId: attr.id, name: value, slug: tslug, position } });
      await prisma.attribute.update({ where: { id: attr.id }, data: { syncStatus: "pending" } });
      termIds.push(t.id);
    }
  }
  return { attributeId: attr.id, termIds };
}

function baseFromExisting(p: Product | null) {
  if (!p) return {};
  return {
    type: p.type, name: p.name, slug: p.slug, sku: p.sku, status: p.status,
    description: p.description, shortDescription: p.shortDescription,
    regularPrice: p.regularPrice ?? "", salePrice: p.salePrice ?? "",
    manageStock: p.manageStock, stockQuantity: p.stockQuantity ?? "", stockStatus: p.stockStatus,
    weight: p.weight ?? "", length: p.length ?? "", width: p.width ?? "", height: p.height ?? "",
    images: p.images.map((i) => ({ url: i.url, alt: i.alt })),
    categoryIds: p.categories.map((c) => c.id),
  };
}

const FIELD: Record<string, keyof ParsedCsvRow> = {
  type: "type", name: "name", status: "status", description: "description",
  short_description: "shortDescription", regular_price: "regularPrice", sale_price: "salePrice",
  manage_stock: "manageStock", stock_quantity: "stockQuantity", stock_status: "stockStatus",
  weight: "weight", length: "length", width: "width", height: "height",
};

export async function importCsvRows(prisma: PrismaClient, rows: ParsedCsvRow[]): Promise<CsvImportResult> {
  const result: CsvImportResult = { created: 0, updated: 0, errors: [], productIds: [] };
  const catCache = new Map<string, string>();
  const touched = new Set<string>();

  // 1. Products (non-variation rows)
  for (const row of rows.filter((r) => r.type !== "variation")) {
    try {
      const existingRow = await prisma.product.findUnique({ where: { sku: row.sku } });
      const existing = existingRow ? await loadProduct(prisma, existingRow.id) : null;
      const raw: Record<string, unknown> = { ...baseFromExisting(existing), sku: row.sku };
      for (const [col, key] of Object.entries(FIELD)) if (row.present.has(col)) raw[key] = row[key];
      if (!existing && !row.present.has("type")) raw.type = "simple";
      if (row.present.has("images")) raw.images = row.images.map((url) => ({ url, alt: "" }));
      // Validate before resolving categories/attributes so a bad row leaves no orphan taxonomy rows behind.
      productInput.parse({ ...raw, categoryIds: [] });
      if (row.present.has("categories")) {
        raw.categoryIds = [];
        for (const path of row.categories) (raw.categoryIds as string[]).push(await resolveCategoryPath(prisma, path, catCache));
      }
      const input = productInput.parse(raw);

      let attributes;
      if (row.present.has("attributes")) {
        attributes = [];
        for (const a of row.attributes) {
          const { attributeId, termIds } = await resolveAttribute(prisma, a.name, a.values);
          attributes.push({ attributeId, termIds, usedForVariations: a.variation });
        }
      }
      const customFields = Object.keys(row.meta).length ? row.meta : undefined;

      const id = await saveProduct(prisma, existing?.id ?? null, { ...input, attributes, customFields });
      touched.add(id);
      if (existing) result.updated++;
      else result.created++;
    } catch (e) {
      result.errors.push({ sku: row.sku, message: message(e) });
    }
  }

  // 2. Variations, grouped by parent (merge: variations not in the file are kept)
  const byParent = new Map<string, ParsedCsvRow[]>();
  for (const r of rows.filter((x) => x.type === "variation")) byParent.set(r.parentSku, [...(byParent.get(r.parentSku) ?? []), r]);
  for (const [parentSku, vrows] of byParent) {
    const parent = await prisma.product.findUnique({ where: { sku: parentSku } });
    if (!parent || parent.type !== "variable") {
      for (const r of vrows) result.errors.push({ sku: r.sku, message: `Parent ${parentSku} not found or not a variable product` });
      continue;
    }
    const current = await prisma.variation.findMany({
      where: { productId: parent.id },
      include: { options: true },
      orderBy: { position: "asc" },
    });
    const writes = new Map<string, VariationWrite>(
      current.map((c) => [
        c.sku,
        {
          id: c.id, sku: c.sku, regularPrice: c.regularPrice, salePrice: c.salePrice, manageStock: c.manageStock,
          stockQuantity: c.stockQuantity, stockStatus: c.stockStatus as VariationWrite["stockStatus"],
          imageUrl: c.imageUrl, termIds: c.options.map((o) => o.termId),
        },
      ]),
    );
    for (const r of vrows) {
      try {
        const prev = writes.get(r.sku);
        const money = (s: string) => (s === "" ? null : Number(s).toFixed(2));
        if ([r.regularPrice, r.salePrice].some((x) => x !== "" && !/^\d+(\.\d{1,2})?$/.test(x))) {
          throw new Error("price must be a number like 19.99");
        }
        if (r.present.has("stock_quantity") && r.stockQuantity !== "" && !/^\d+$/.test(r.stockQuantity.trim())) {
          throw new Error("stock_quantity must be a whole number");
        }
        if (r.present.has("stock_status") && r.stockStatus && !(STOCK_STATUSES as readonly string[]).includes(r.stockStatus)) {
          throw new Error(`stock_status must be one of ${STOCK_STATUSES.join(", ")}`);
        }
        const termIds: string[] = [];
        for (const a of r.attributes) termIds.push(...(await resolveAttribute(prisma, a.name, a.values)).termIds);
        writes.set(r.sku, {
          id: prev?.id ?? null,
          sku: r.sku,
          regularPrice: r.present.has("regular_price") ? money(r.regularPrice) : prev?.regularPrice ?? null,
          salePrice: r.present.has("sale_price") ? money(r.salePrice) : prev?.salePrice ?? null,
          manageStock: r.present.has("manage_stock") ? ["1", "true", "yes"].includes(r.manageStock.toLowerCase()) : prev?.manageStock ?? false,
          stockQuantity: r.present.has("stock_quantity") && r.stockQuantity !== "" ? Number(r.stockQuantity.trim()) : prev?.stockQuantity ?? null,
          stockStatus: (r.present.has("stock_status") && r.stockStatus ? r.stockStatus : prev?.stockStatus ?? "instock") as VariationWrite["stockStatus"],
          imageUrl: r.present.has("images") ? r.images[0] ?? null : prev?.imageUrl ?? null,
          termIds: r.present.has("attributes") ? termIds : prev?.termIds ?? [],
        });
      } catch (e) {
        result.errors.push({ sku: r.sku, message: message(e) });
      }
    }
    try {
      await setVariations(prisma, parent.id, [...writes.values()]);
      touched.add(parent.id);
    } catch (e) {
      result.errors.push({ sku: parentSku, message: `Variations: ${message(e)}` });
    }
  }

  // 3. Grouped links (children may appear later in the file than their parent)
  for (const row of rows.filter((r) => r.type === "grouped" && r.present.has("children"))) {
    try {
      const parent = await prisma.product.findUnique({ where: { sku: row.sku } });
      if (!parent || parent.type !== "grouped") {
        result.errors.push({ sku: row.sku, message: "Grouped product was not imported, so its linked products were skipped" });
        continue;
      }
      const wanted = [...new Set(row.children)].filter((s) => s !== row.sku);
      const children = await prisma.product.findMany({ where: { sku: { in: wanted } }, select: { id: true, sku: true, type: true } });
      const missing = wanted.filter((s) => !children.some((c) => c.sku === s));
      if (missing.length) result.errors.push({ sku: row.sku, message: `Unknown linked products: ${missing.join(", ")}` });
      const nested = children.filter((c) => c.type === "grouped").map((c) => c.sku);
      if (nested.length) {
        result.errors.push({ sku: row.sku, message: `A grouped product cannot contain grouped products: ${nested.join(", ")}` });
        continue;
      }
      const ordered = wanted.map((s) => children.find((c) => c.sku === s)).filter((c): c is NonNullable<typeof c> => !!c);
      await prisma.$transaction([
        prisma.groupedChild.deleteMany({ where: { parentId: parent.id } }),
        prisma.groupedChild.createMany({ data: ordered.map((c, position) => ({ parentId: parent.id, childId: c.id, position })) }),
      ]);
      touched.add(parent.id);
    } catch (e) {
      result.errors.push({ sku: row.sku, message: `Linked products: ${message(e)}` });
    }
  }
  result.productIds = [...touched];
  return result;
}
