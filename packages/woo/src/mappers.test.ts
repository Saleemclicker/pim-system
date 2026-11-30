import { describe, expect, it } from "vitest";
import { color, makeProduct, makeVariation, size } from "@pim/core/src/test-fixtures";
import {
  MappingError,
  toWooAttribute,
  toWooCategory,
  toWooProduct,
  toWooTerm,
  toWooVariation,
  staleMetaKeys,
} from "./mappers";

describe("toWooProduct", () => {
  it("maps a simple product", () => {
    const body = toWooProduct(makeProduct({ customFields: [{ key: "brand", value: "Acme" }] }));
    expect(body).toEqual({
      name: "Coffee Mug",
      slug: "coffee-mug",
      type: "simple",
      status: "publish",
      sku: "MUG-1",
      description: "A ceramic mug.",
      short_description: "Mug",
      regular_price: "12.50",
      sale_price: "",
      manage_stock: true,
      stock_quantity: 10,
      stock_status: "instock",
      weight: "0.4",
      dimensions: { length: "10", width: "8", height: "12" },
      categories: [{ id: 5 }],
      images: [{ src: "https://example.com/mug.jpg", alt: "Mug" }],
      attributes: [],
      meta_data: [
        { key: "pim_id", value: "p1" },
        { key: "pim_brand", value: "Acme" },
      ],
    });
  });

  it("reuses uploaded image ids instead of re-sideloading", () => {
    const body = toWooProduct(makeProduct({ images: [{ url: "https://x/a.jpg", alt: "", wooId: 77 }] }));
    expect(body.images).toEqual([{ id: 77, alt: "" }]);
  });

  it("variable product: no parent price, attributes flagged for variations", () => {
    const body = toWooProduct(
      makeProduct({
        type: "variable",
        regularPrice: "9.00",
        attributes: [
          { attribute: color, terms: color.terms, visible: true, usedForVariations: true },
          { attribute: size, terms: [size.terms[0]!], visible: false, usedForVariations: false },
        ],
      }),
    );
    expect(body.regular_price).toBeUndefined();
    expect(body.sale_price).toBeUndefined();
    expect(body.attributes).toEqual([
      { id: 1, position: 0, visible: true, variation: true, options: ["Red", "Blue"] },
      { id: 2, position: 1, visible: false, variation: false, options: ["S"] },
    ]);
  });

  it("grouped product: links children by woo id, no price/stock management", () => {
    const body = toWooProduct(
      makeProduct({ type: "grouped", children: [{ id: "c", sku: "C", wooId: 300 }] }),
    );
    expect(body.grouped_products).toEqual([300]);
    expect(body.regular_price).toBeUndefined();
    expect(body.manage_stock).toBe(false);
  });

  it("fails loudly when a dependency has not been synced yet", () => {
    expect(() => toWooProduct(makeProduct({ categories: [{ id: "c", name: "New", wooId: null }] }))).toThrow(MappingError);
    expect(() =>
      toWooProduct(makeProduct({ type: "grouped", children: [{ id: "c", sku: "C", wooId: null }] })),
    ).toThrow(/C/);
  });
});

describe("toWooVariation", () => {
  it("maps prices, stock and attribute options", () => {
    expect(toWooVariation(makeVariation({ salePrice: "15.00", imageUrl: "https://x/v.jpg" }))).toEqual({
      sku: "TEE-RED-S",
      regular_price: "20.00",
      sale_price: "15.00",
      manage_stock: false,
      stock_quantity: null,
      stock_status: "instock",
      weight: "",
      dimensions: { length: "", width: "", height: "" },
      image: { src: "https://x/v.jpg" },
      attributes: [
        { id: 1, option: "Red" },
        { id: 2, option: "S" },
      ],
    });
  });

  it("includes id when already synced and reuses image id", () => {
    const v = toWooVariation(makeVariation({ wooId: 9, imageUrl: "https://x/v.jpg", imageWooId: 4 }));
    expect(v.id).toBe(9);
    expect(v.image).toEqual({ id: 4 });
  });
});

describe("taxonomy mappers", () => {
  it("category with parent woo id", () => {
    expect(
      toWooCategory({ id: "c", name: "Tees", slug: "tees", parentId: "p", description: "", wooId: null }, 12),
    ).toEqual({ name: "Tees", slug: "tees", parent: 12, description: "" });
  });
  it("attribute and term", () => {
    expect(toWooAttribute(color)).toEqual({ name: "Color", slug: "color", type: "select", order_by: "menu_order", has_archives: false });
    expect(toWooTerm(color.terms[0]!, 3)).toEqual({ name: "Red", slug: "red", menu_order: 3 });
  });
});

describe("staleMetaKeys", () => {
  const sent = [{ key: "pim_id" }];
  it("returns keys remote still holds that the PIM no longer sends", () => {
    expect(staleMetaKeys([{ key: "pim_brand", value: "Acme" }], sent)).toEqual(["pim_brand"]);
  });
  it("ignores pim_id, non-pim keys and keys still sent", () => {
    expect(
      staleMetaKeys(
        [
          { key: "pim_id", value: "x" },
          { key: "_edit_lock", value: "1:2" },
          { key: "pim_color", value: "red" },
        ],
        [...sent, { key: "pim_color" }],
      ),
    ).toEqual([]);
  });
  it("ignores remote values already blank", () => {
    expect(staleMetaKeys([{ key: "pim_brand", value: "" }], sent)).toEqual([]);
  });
  it("de-duplicates repeated keys", () => {
    expect(
      staleMetaKeys(
        [
          { key: "pim_brand", value: "A" },
          { key: "pim_brand", value: "B" },
        ],
        sent,
      ),
    ).toEqual(["pim_brand"]);
  });
  it("handles an undefined remote", () => {
    expect(staleMetaKeys(undefined, sent)).toEqual([]);
  });
});
