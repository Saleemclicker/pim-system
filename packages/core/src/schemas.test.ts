import { describe, expect, it } from "vitest";
import { attributeInput, categoryInput, productInput, productRelationsInput, variationInput, variationRowRefs } from "./schemas";

describe("productInput", () => {
  const valid = { type: "simple", name: "Mug", sku: "MUG-1", regularPrice: "12.5" };

  it("accepts minimal input and fills defaults", () => {
    const p = productInput.parse(valid);
    expect(p).toMatchObject({ status: "draft", slug: "mug", stockStatus: "instock", manageStock: false });
    expect(p.regularPrice).toBe("12.50");
  });

  it("rejects bad SKU, bad price and sale >= regular", () => {
    expect(productInput.safeParse({ ...valid, sku: "" }).success).toBe(false);
    expect(productInput.safeParse({ ...valid, sku: "has space" }).success).toBe(false);
    expect(productInput.safeParse({ ...valid, regularPrice: "abc" }).success).toBe(false);
    const sale = productInput.safeParse({ ...valid, regularPrice: "10", salePrice: "12" });
    expect(sale.success).toBe(false);
  });

  it("treats empty strings as null for optional numbers", () => {
    const p = productInput.parse({ ...valid, salePrice: "", weight: "", stockQuantity: "" });
    expect(p.salePrice).toBeNull();
    expect(p.weight).toBeNull();
    expect(p.stockQuantity).toBeNull();
  });

  it("only accepts https/http image URLs", () => {
    expect(productInput.safeParse({ ...valid, images: [{ url: "ftp://x" }] }).success).toBe(false);
    expect(productInput.parse({ ...valid, images: [{ url: "https://x.io/a.png" }] }).images[0]).toEqual({
      url: "https://x.io/a.png",
      alt: "",
    });
  });
});

describe("attributeInput / categoryInput", () => {
  it("derives slugs", () => {
    expect(attributeInput.parse({ name: "Shirt Size" }).slug).toBe("shirt-size");
    expect(categoryInput.parse({ name: "T-Shirts" })).toMatchObject({ slug: "t-shirts", parentId: null });
  });
  it("limits attribute slugs to 28 chars (WooCommerce limit)", () => {
    expect(attributeInput.safeParse({ name: "x".repeat(40) }).success).toBe(false);
  });
});

describe("variationInput", () => {
  it("rejects sale >= regular", () => {
    expect(variationInput.safeParse({ sku: "V-1", regularPrice: "10", salePrice: "12" }).success).toBe(false);
  });
  it("only accepts http(s) image URLs", () => {
    expect(variationInput.safeParse({ sku: "V-1", imageUrl: "ftp://x" }).success).toBe(false);
    expect(variationInput.parse({ sku: "V-1", imageUrl: "" }).imageUrl).toBeNull();
  });
});

describe("productRelationsInput", () => {
  it("fills defaults and rejects empty attribute ids", () => {
    expect(productRelationsInput.parse({})).toEqual({ attributes: [], childIds: [], customFields: {} });
    expect(productRelationsInput.safeParse({ attributes: [{ attributeId: "" }] }).success).toBe(false);
  });
});

describe("variationRowRefs", () => {
  it("rejects non-string term ids", () => {
    expect(variationRowRefs.safeParse({ termIds: [1] }).success).toBe(false);
  });
});
