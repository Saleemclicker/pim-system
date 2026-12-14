import { describe, expect, it } from "vitest";
import { toDomainProduct, type ProductRow } from "./mapping";
import { resolveDatabaseUrl } from "./client";

const now = new Date();
const color = { id: "a1", name: "Color", slug: "color", wooId: 7 };
const red = { id: "t1", attributeId: "a1", name: "Red", slug: "red", position: 0, wooId: 70 };

const row: ProductRow = {
  id: "p1", type: "variable", name: "Tee", slug: "tee", sku: "TEE", status: "publish",
  description: "d", shortDescription: "s", regularPrice: null, salePrice: null,
  manageStock: false, stockQuantity: null, stockStatus: "instock",
  weight: null, length: null, width: null, height: null,
  wooId: 99, syncStatus: "synced", syncError: null, lastSyncedAt: now, createdAt: now, updatedAt: now,
  images: [
    { id: "i2", productId: "p1", url: "https://b", alt: "", position: 1, wooId: null },
    { id: "i1", productId: "p1", url: "https://a", alt: "A", position: 0, wooId: 5 },
  ],
  categories: [{ productId: "p1", categoryId: "c1", category: { id: "c1", name: "Shirts", wooId: 3 } }],
  attributes: [
    {
      id: "pa1", productId: "p1", attributeId: "a1", visible: true, usedForVariations: true, position: 0,
      attribute: color, terms: [{ productAttributeId: "pa1", termId: "t1", term: red }],
    },
  ],
  variations: [
    {
      id: "v1", productId: "p1", sku: "TEE-RED", regularPrice: "20.00", salePrice: null,
      manageStock: false, stockQuantity: null, stockStatus: "instock",
      weight: null, length: null, width: null, height: null, imageUrl: null, imageWooId: null,
      position: 0, wooId: null, createdAt: now, updatedAt: now,
      options: [{ variationId: "v1", termId: "t1", term: { ...red, attribute: color } }],
    },
  ],
  children: [],
  customFields: [{ productId: "p1", fieldId: "f1", value: "Acme", field: { key: "brand" } }],
};

describe("toDomainProduct", () => {
  it("maps a Prisma row to the domain Product", () => {
    const p = toDomainProduct(row);
    expect(p.type).toBe("variable");
    expect(p.images.map((i) => i.url)).toEqual(["https://a", "https://b"]); // sorted by position
    expect(p.categories).toEqual([{ id: "c1", name: "Shirts", wooId: 3 }]);
    expect(p.attributes[0]).toMatchObject({ attribute: color, usedForVariations: true });
    expect(p.attributes[0]!.terms).toEqual([{ id: "t1", name: "Red", slug: "red", wooId: 70 }]);
    expect(p.variations[0]!.options[0]).toEqual({
      attribute: color,
      term: { id: "t1", name: "Red", slug: "red", wooId: 70 },
    });
    expect(p.customFields).toEqual([{ key: "brand", value: "Acme" }]);
  });
});

describe("resolveDatabaseUrl", () => {
  it("anchors relative sqlite paths at packages/db/prisma", () => {
    expect(resolveDatabaseUrl("file:./pim.db", "/repo").replace(/\\/g, "/")).toBe(
      "file:/repo/packages/db/prisma/pim.db",
    );
    expect(resolveDatabaseUrl("file:/abs/x.db", "/repo")).toBe("file:/abs/x.db");
  });
});
