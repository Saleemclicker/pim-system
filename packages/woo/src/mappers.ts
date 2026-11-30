import type { Attribute, Category, Product, Term, Variation } from "@pim/core";

/** Thrown when a payload references something (category, attribute, child…) not yet in WooCommerce. */
export class MappingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MappingError";
  }
}

const s = (v: string | null | undefined) => v ?? "";

function requireWooId(wooId: number | null, what: string): number {
  if (wooId == null) throw new MappingError(`${what} has not been synced to WooCommerce yet`);
  return wooId;
}

export interface WooProductBody {
  name: string;
  slug: string;
  type: Product["type"];
  status: Product["status"];
  sku: string;
  description: string;
  short_description: string;
  regular_price?: string;
  sale_price?: string;
  manage_stock: boolean;
  stock_quantity?: number | null;
  stock_status?: string;
  weight: string;
  dimensions: { length: string; width: string; height: string };
  categories: { id: number }[];
  images: ({ id: number; alt: string } | { src: string; alt: string })[];
  attributes: { id: number; position: number; visible: boolean; variation: boolean; options: string[] }[];
  grouped_products?: number[];
  meta_data: { key: string; value: string }[];
}

export function toWooProduct(p: Product): WooProductBody {
  const body: WooProductBody = {
    name: p.name,
    slug: p.slug,
    type: p.type,
    status: p.status,
    sku: p.sku,
    description: p.description,
    short_description: p.shortDescription,
    manage_stock: p.type === "grouped" ? false : p.manageStock,
    stock_quantity: p.stockQuantity,
    stock_status: p.stockStatus,
    weight: s(p.weight),
    dimensions: { length: s(p.length), width: s(p.width), height: s(p.height) },
    categories: p.categories.map((c) => ({ id: requireWooId(c.wooId, `Category "${c.name}"`) })),
    images: p.images.map((i) => (i.wooId != null ? { id: i.wooId, alt: i.alt } : { src: i.url, alt: i.alt })),
    attributes: p.attributes.map((a, position) => ({
      id: requireWooId(a.attribute.wooId, `Attribute "${a.attribute.name}"`),
      position,
      visible: a.visible,
      variation: p.type === "variable" && a.usedForVariations,
      options: a.terms.map((t) => t.name),
    })),
    meta_data: [
      { key: "pim_id", value: p.id },
      ...p.customFields.map((f) => ({ key: `pim_${f.key}`, value: f.value })),
    ],
  };

  if (p.type === "simple") {
    body.regular_price = s(p.regularPrice);
    body.sale_price = s(p.salePrice);
  }
  if (p.type === "grouped") {
    body.grouped_products = p.children.map((c) => requireWooId(c.wooId, `Linked product ${c.sku}`));
    delete body.stock_quantity;
  }
  return body;
}

export interface WooVariationBody {
  id?: number;
  sku: string;
  regular_price: string;
  sale_price: string;
  manage_stock: boolean;
  stock_quantity: number | null;
  stock_status: string;
  weight: string;
  dimensions: { length: string; width: string; height: string };
  image?: { id: number } | { src: string };
  attributes: { id: number; option: string }[];
}

export function toWooVariation(v: Variation): WooVariationBody {
  const body: WooVariationBody = {
    sku: v.sku,
    regular_price: s(v.regularPrice),
    sale_price: s(v.salePrice),
    manage_stock: v.manageStock,
    stock_quantity: v.stockQuantity,
    stock_status: v.stockStatus,
    weight: s(v.weight),
    dimensions: { length: s(v.length), width: s(v.width), height: s(v.height) },
    attributes: v.options.map((o) => ({
      id: requireWooId(o.attribute.wooId, `Attribute "${o.attribute.name}"`),
      option: o.term.name,
    })),
  };
  if (v.wooId != null) body.id = v.wooId;
  if (v.imageWooId != null) body.image = { id: v.imageWooId };
  else if (v.imageUrl) body.image = { src: v.imageUrl };
  return { ...(body.id != null ? { id: body.id } : {}), ...body };
}

export function toWooCategory(c: Category, parentWooId: number | null) {
  return { name: c.name, slug: c.slug, parent: parentWooId ?? 0, description: c.description };
}

export function toWooAttribute(a: Pick<Attribute, "name" | "slug">) {
  return { name: a.name, slug: a.slug, type: "select", order_by: "menu_order", has_archives: false };
}

export function toWooTerm(t: Pick<Term, "name" | "slug">, menuOrder: number) {
  return { name: t.name, slug: t.slug, menu_order: menuOrder };
}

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
