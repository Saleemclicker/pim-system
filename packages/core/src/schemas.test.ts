import { describe, expect, it } from "vitest";
import { attributeInput, categoryInput, productInput } from "./schemas";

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
