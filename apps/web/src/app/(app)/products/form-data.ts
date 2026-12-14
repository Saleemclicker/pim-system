import "server-only";
import type { Product } from "@pim/core";
import { categoryTree, prisma } from "@/lib/server";
import type { ProductFormPayload } from "./actions";
import type { FormOptions } from "./product-form";

export async function loadFormOptions(excludeProductId?: string): Promise<FormOptions> {
  const [tree, attributes, fields, linkable] = await Promise.all([
    categoryTree(),
    prisma.attribute.findMany({ orderBy: { name: "asc" }, include: { terms: { orderBy: { position: "asc" } } } }),
    prisma.customFieldDef.findMany({ orderBy: { position: "asc" } }),
    prisma.product.findMany({
      where: { type: { not: "grouped" }, ...(excludeProductId ? { id: { not: excludeProductId } } : {}) },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true, type: true },
    }),
  ]);
  return {
    categories: tree.map((c) => ({ id: c.id, name: c.name, depth: c.depth })),
    attributes: attributes.map((a) => ({ id: a.id, name: a.name, terms: a.terms.map((t) => ({ id: t.id, name: t.name })) })),
    customFields: fields.map((f) => ({ key: f.key, label: f.label, type: f.type, options: JSON.parse(f.options) as string[] })),
    linkable,
  };
}

export const emptyPayload = (): ProductFormPayload => ({
  id: null, type: "simple", name: "", slug: "", sku: "", status: "draft", description: "", shortDescription: "",
  regularPrice: "", salePrice: "", manageStock: false, stockQuantity: "", stockStatus: "instock",
  weight: "", length: "", width: "", height: "", images: [], categoryIds: [], attributes: [], childIds: [], customFields: {},
});

export function toPayload(p: Product): ProductFormPayload {
  return {
    id: p.id,
    type: p.type,
    name: p.name,
    slug: p.slug,
    sku: p.sku,
    status: p.status,
    description: p.description,
    shortDescription: p.shortDescription,
    regularPrice: p.regularPrice ?? "",
    salePrice: p.salePrice ?? "",
    manageStock: p.manageStock,
    stockQuantity: p.stockQuantity?.toString() ?? "",
    stockStatus: p.stockStatus,
    weight: p.weight ?? "",
    length: p.length ?? "",
    width: p.width ?? "",
    height: p.height ?? "",
    images: p.images.map((i) => ({ url: i.url, alt: i.alt })),
    categoryIds: p.categories.map((c) => c.id),
    attributes: p.attributes.map((a) => ({
      attributeId: a.attribute.id,
      termIds: a.terms.map((t) => t.id),
      visible: a.visible,
      usedForVariations: a.usedForVariations,
    })),
    childIds: p.children.map((c) => c.id),
    customFields: Object.fromEntries(p.customFields.map((f) => [f.key, f.value])),
  };
}
