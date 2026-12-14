import type { Prisma, PrismaClient } from "@prisma/client";
import type {
  Product,
  ProductStatus,
  ProductType,
  StockStatus,
  Term,
} from "@pim/core";

/** Everything needed to build a full domain Product. */
export const productInclude = {
  images: true,
  categories: { include: { category: { select: { id: true, name: true, wooId: true } } } },
  attributes: {
    include: {
      attribute: { select: { id: true, name: true, slug: true, wooId: true } },
      terms: { include: { term: true } },
    },
  },
  variations: {
    include: {
      options: {
        include: {
          term: {
            include: { attribute: { select: { id: true, name: true, slug: true, wooId: true } } },
          },
        },
      },
    },
  },
  children: { include: { child: { select: { id: true, sku: true, wooId: true } } } },
  customFields: { include: { field: { select: { key: true } } } },
} satisfies Prisma.ProductInclude;

type FullRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;
/** Row shape accepted by the mapper (children loosened for test fixtures). */
export type ProductRow = Omit<FullRow, "children"> & {
  children: { position: number; child: { id: string; sku: string; wooId: number | null } }[];
};

const toTerm = (t: { id: string; name: string; slug: string; wooId: number | null }): Term => ({
  id: t.id,
  name: t.name,
  slug: t.slug,
  wooId: t.wooId,
});

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

export function toDomainProduct(r: ProductRow): Product {
  return {
    id: r.id,
    type: r.type as ProductType,
    name: r.name,
    slug: r.slug,
    sku: r.sku,
    status: r.status as ProductStatus,
    description: r.description,
    shortDescription: r.shortDescription,
    regularPrice: r.regularPrice,
    salePrice: r.salePrice,
    manageStock: r.manageStock,
    stockQuantity: r.stockQuantity,
    stockStatus: r.stockStatus as StockStatus,
    weight: r.weight,
    length: r.length,
    width: r.width,
    height: r.height,
    wooId: r.wooId,
    images: [...r.images].sort(byPosition).map((i) => ({ url: i.url, alt: i.alt, wooId: i.wooId })),
    categories: r.categories.map((c) => ({ ...c.category })),
    attributes: [...r.attributes].sort(byPosition).map((pa) => ({
      attribute: { ...pa.attribute },
      terms: pa.terms
        .map((t) => t.term)
        .sort(byPosition)
        .map(toTerm),
      visible: pa.visible,
      usedForVariations: pa.usedForVariations,
    })),
    variations: [...r.variations].sort(byPosition).map((v) => ({
      id: v.id,
      sku: v.sku,
      regularPrice: v.regularPrice,
      salePrice: v.salePrice,
      manageStock: v.manageStock,
      stockQuantity: v.stockQuantity,
      stockStatus: v.stockStatus as StockStatus,
      weight: v.weight,
      length: v.length,
      width: v.width,
      height: v.height,
      imageUrl: v.imageUrl,
      imageWooId: v.imageWooId,
      wooId: v.wooId,
      options: v.options.map((o) => ({ attribute: { ...o.term.attribute }, term: toTerm(o.term) })),
    })),
    children: [...r.children].sort(byPosition).map((c) => ({ ...c.child })),
    customFields: r.customFields.map((c) => ({ key: c.field.key, value: c.value })),
  };
}

export async function loadProduct(prisma: PrismaClient, id: string): Promise<Product | null> {
  const row = await prisma.product.findUnique({ where: { id }, include: productInclude });
  return row ? toDomainProduct(row) : null;
}
