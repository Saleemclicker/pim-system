import { productInput } from "@pim/core";
import { saveAttribute, saveCategory, saveProduct, setVariations, type PrismaClient } from "@pim/db";
import { syncProduct, type SyncContext } from "@pim/woo";

export const IMG = {
  tee: "https://placehold.co/800x800/2563eb/ffffff.png?text=E2E+Tee",
  mug: "https://placehold.co/800x800/16a34a/ffffff.png?text=E2E+Mug",
  set: "https://placehold.co/800x800/9333ea/ffffff.png?text=Gift+Set",
};

async function categoryBySlug(prisma: PrismaClient, name: string, slug: string, parentId: string | null = null) {
  const existing = await prisma.category.findUnique({ where: { slug } });
  return saveCategory(prisma, existing?.id ?? null, { name, slug, description: "", parentId });
}

async function attributeBySlug(prisma: PrismaClient, name: string, slug: string, terms: string[]) {
  const existing = await prisma.attribute.findUnique({ where: { slug } });
  return saveAttribute(prisma, existing?.id ?? null, {
    name,
    slug,
    terms: terms.map((t) => ({ name: t, slug: t.toLowerCase() })),
  });
}

async function productBySku(prisma: PrismaClient, raw: Record<string, unknown> & { sku: string }, extra: object = {}) {
  const existing = await prisma.product.findUnique({ where: { sku: raw.sku } });
  return saveProduct(prisma, existing?.id ?? null, { ...productInput.parse(raw), ...extra });
}

/**
 * Idempotently builds the fixed E2E demo catalog in the PIM and pushes it to WooCommerce
 * through the real sync engine. Returns the PIM product ids.
 */
export async function seedAndSyncE2ECatalog(ctx: SyncContext) {
  const { prisma } = ctx;
  await prisma.customFieldDef.upsert({ where: { key: "brand" }, create: { key: "brand", label: "Brand" }, update: {} });

  const apparel = await categoryBySlug(prisma, "E2E Apparel", "e2e-apparel");
  const tees = await categoryBySlug(prisma, "E2E T-Shirts", "e2e-t-shirts", apparel.id);
  const kitchen = await categoryBySlug(prisma, "E2E Kitchen", "e2e-kitchen");

  const color = await attributeBySlug(prisma, "E2E Color", "e2ecolor", ["Red", "Blue"]);
  const size = await attributeBySlug(prisma, "E2E Size", "e2esize", ["S", "M"]);

  const mug = await productBySku(
    prisma,
    {
      type: "simple", sku: "E2E-MUG", name: "E2E Mug", status: "publish",
      description: "A stoneware mug managed by the PIM.", shortDescription: "Stoneware mug",
      regularPrice: "12.50", manageStock: true, stockQuantity: "25",
      images: [{ url: IMG.mug, alt: "E2E Mug" }], categoryIds: [kitchen.id],
    },
    { customFields: { brand: "Acme" } },
  );

  const tee = await productBySku(
    prisma,
    {
      type: "variable", sku: "E2E-TEE", name: "E2E Tee", status: "publish",
      description: "A cotton tee with colour and size variations.", shortDescription: "Cotton tee",
      images: [{ url: IMG.tee, alt: "E2E Tee" }], categoryIds: [tees.id],
    },
    {
      attributes: [
        { attributeId: color.id, termIds: color.terms.map((t) => t.id), usedForVariations: true },
        { attributeId: size.id, termIds: size.terms.map((t) => t.id), usedForVariations: true },
      ],
    },
  );
  const existingVars = await prisma.variation.findMany({ where: { productId: tee }, include: { options: true } });
  const byKey = new Map(existingVars.map((v) => [v.options.map((o) => o.termId).sort().join("&"), v.id]));
  await setVariations(
    prisma,
    tee,
    color.terms.flatMap((c) =>
      size.terms.map((s) => ({
        id: byKey.get([c.id, s.id].sort().join("&")) ?? null,
        sku: `E2E-TEE-${c.slug.toUpperCase()}-${s.slug.toUpperCase()}`,
        regularPrice: c.slug === "red" ? "20.00" : "22.00",
        termIds: [c.id, s.id],
      })),
    ),
  );

  const set = await productBySku(
    prisma,
    {
      type: "grouped", sku: "E2E-SET", name: "E2E Gift Set", status: "publish",
      description: "Mug and tee, better together.", images: [{ url: IMG.set, alt: "Gift set" }],
      categoryIds: [apparel.id],
    },
    { childIds: [mug, tee] },
  );

  const results = {
    mug: await syncProduct(ctx, mug),
    tee: await syncProduct(ctx, tee),
    set: await syncProduct(ctx, set),
  };
  return { ids: { mug, tee, set }, results };
}
