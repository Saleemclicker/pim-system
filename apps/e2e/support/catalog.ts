import { seedCatalog, syncSeededCatalog, type CatalogSpec, type SyncContext } from "@pim/woo";

export const IMG = {
  tee: "https://placehold.co/800x800/2563eb/ffffff.png?text=E2E+Tee",
  mug: "https://placehold.co/800x800/16a34a/ffffff.png?text=E2E+Mug",
  set: "https://placehold.co/800x800/9333ea/ffffff.png?text=Gift+Set",
};

export const E2E_CATALOG: CatalogSpec = {
  customFields: [{ key: "brand", label: "Brand" }],
  categories: [
    { key: "apparel", name: "E2E Apparel", slug: "e2e-apparel" },
    { key: "tees", name: "E2E T-Shirts", slug: "e2e-t-shirts", parent: "apparel" },
    { key: "kitchen", name: "E2E Kitchen", slug: "e2e-kitchen" },
  ],
  attributes: [
    { key: "color", name: "E2E Color", slug: "e2ecolor", terms: ["Red", "Blue"] },
    { key: "size", name: "E2E Size", slug: "e2esize", terms: ["S", "M"] },
  ],
  products: [
    {
      key: "mug",
      fields: {
        type: "simple", sku: "E2E-MUG", name: "E2E Mug", status: "publish",
        description: "A stoneware mug managed by the PIM.", shortDescription: "Stoneware mug",
        regularPrice: "12.50", manageStock: true, stockQuantity: "25",
        images: [{ url: IMG.mug, alt: "E2E Mug" }],
      },
      categories: ["kitchen"],
      customFields: { brand: "Acme" },
    },
    {
      key: "tee",
      fields: {
        type: "variable", sku: "E2E-TEE", name: "E2E Tee", status: "publish",
        description: "A cotton tee with colour and size variations.", shortDescription: "Cotton tee",
        images: [{ url: IMG.tee, alt: "E2E Tee" }],
      },
      categories: ["tees"],
      variationAttributes: ["color", "size"],
      variationPrice: ([color]) => (color === "red" ? "20.00" : "22.00"),
    },
    {
      key: "set",
      fields: {
        type: "grouped", sku: "E2E-SET", name: "E2E Gift Set", status: "publish",
        description: "Mug and tee, better together.", images: [{ url: IMG.set, alt: "Gift set" }],
      },
      categories: ["apparel"],
      children: ["mug", "tee"],
    },
  ],
};

/**
 * Idempotently builds the fixed E2E demo catalog in the PIM and pushes it to WooCommerce
 * through the real sync engine. Returns the PIM product ids.
 */
export async function seedAndSyncE2ECatalog(ctx: SyncContext) {
  const seeded = await seedCatalog(ctx.prisma, E2E_CATALOG);
  const results = await syncSeededCatalog(ctx, E2E_CATALOG, seeded);
  return {
    ids: { mug: seeded.ids.mug!, tee: seeded.ids.tee!, set: seeded.ids.set! },
    results: { mug: results.mug!, tee: results.tee!, set: results.set! },
  };
}
