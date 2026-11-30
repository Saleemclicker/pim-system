import type { CatalogSpec } from "./catalog-seed";

const img = (hex: string, text: string) => `https://placehold.co/800x800/${hex}/ffffff.png?text=${text}`;

/**
 * Demo catalog loaded by `npm run db:seed`. All SKUs are DEMO-*, slugs demo-* / demo*, so it never
 * collides with real or E2E data. Re-seeding overwrites manual edits to these records.
 */
export const DEMO_CATALOG: CatalogSpec = {
  customFields: [
    { key: "brand", label: "Brand" },
    { key: "material", label: "Material" },
  ],
  categories: [
    { key: "apparel", name: "Apparel", slug: "demo-apparel" },
    { key: "tshirts", name: "T-Shirts", slug: "demo-t-shirts", parent: "apparel" },
    { key: "hoodies", name: "Hoodies", slug: "demo-hoodies", parent: "apparel" },
    { key: "home", name: "Home & Kitchen", slug: "demo-home-kitchen" },
  ],
  attributes: [
    { key: "color", name: "Color", slug: "democolor", terms: ["Black", "White", "Navy"] },
    { key: "size", name: "Size", slug: "demosize", terms: ["S", "M", "L"] },
  ],
  products: [
    {
      key: "mug",
      fields: {
        type: "simple", sku: "DEMO-MUG", name: "Stoneware Mug", status: "publish",
        description: "A hand-glazed stoneware mug that keeps coffee warm and looks good doing it.",
        shortDescription: "Hand-glazed stoneware mug",
        regularPrice: "14.00", manageStock: true, stockQuantity: "40",
        images: [{ url: img("0f766e", "Stoneware+Mug"), alt: "Stoneware Mug" }],
      },
      categories: ["home"],
      customFields: { brand: "Northwind", material: "Stoneware" },
    },
    {
      key: "tee",
      fields: {
        type: "variable", sku: "DEMO-TEE", name: "Classic Tee", status: "publish",
        description: "A soft everyday cotton tee, available in three colours and three sizes.",
        shortDescription: "Soft everyday cotton tee",
        images: [{ url: img("1d4ed8", "Classic+Tee"), alt: "Classic Tee" }],
      },
      categories: ["tshirts"],
      customFields: { brand: "Northwind", material: "Cotton" },
      variationAttributes: ["color", "size"],
      variationPrice: ([color]) => (color === "white" ? "22.00" : "24.00"),
    },
    {
      key: "hoodie",
      fields: {
        type: "variable", sku: "DEMO-HOODIE", name: "Zip Hoodie", status: "publish",
        description: "A heavyweight zip-up hoodie with a brushed fleece lining.",
        shortDescription: "Heavyweight zip hoodie",
        images: [{ url: img("7c3aed", "Zip+Hoodie"), alt: "Zip Hoodie" }],
      },
      categories: ["hoodies"],
      variationAttributes: ["size"],
      variationPrice: () => "49.00",
    },
    {
      // Intentionally incomplete (no description, no image) so the demo shows completeness < 100%.
      key: "tote",
      fields: {
        type: "simple", sku: "DEMO-TOTE", name: "Canvas Tote", status: "draft",
        regularPrice: "18.00",
      },
      categories: ["home"],
    },
    {
      key: "bundle",
      fields: {
        type: "grouped", sku: "DEMO-BUNDLE", name: "Starter Bundle", status: "publish",
        description: "Our mug and classic tee together, the easiest way to start.",
        images: [{ url: img("b45309", "Starter+Bundle"), alt: "Starter Bundle" }],
      },
      categories: ["apparel"],
      children: ["mug", "tee"],
    },
  ],
};
