import { describe, expect, it } from "vitest";
import { completeness } from "./completeness";
import { color, makeProduct, makeVariation, size } from "./test-fixtures";

describe("completeness", () => {
  it("is 100% for a fully filled simple product", () => {
    expect(completeness(makeProduct())).toEqual({ score: 100, missing: [] });
  });

  it("lists missing fields and lowers the score", () => {
    const r = completeness(makeProduct({ description: "  ", images: [], regularPrice: null }));
    expect(r.missing).toEqual(["description", "image", "price"]);
    expect(r.score).toBe(50); // 3 of 6 checks pass
  });

  it("variable product needs a variation attribute and priced variations", () => {
    const base = makeProduct({ type: "variable", regularPrice: null });
    expect(completeness(base).missing).toEqual(["variation attribute", "variations"]);

    const withVariations = makeProduct({
      type: "variable",
      regularPrice: null,
      attributes: [
        { attribute: color, terms: color.terms, visible: true, usedForVariations: true },
      ],
      variations: [makeVariation(), makeVariation({ id: "v2", sku: "X", regularPrice: null })],
    });
    expect(completeness(withVariations).missing).toEqual(["variation prices"]);
  });

  it("grouped product needs children and no price", () => {
    const g = makeProduct({ type: "grouped", regularPrice: null });
    expect(completeness(g).missing).toEqual(["linked products"]);
    expect(
      completeness({ ...g, children: [{ id: "x", sku: "X", wooId: null }] }).score,
    ).toBe(100);
  });

  it("ignores unused attributes for variation checks", () => {
    const p = makeProduct({
      type: "variable",
      regularPrice: null,
      attributes: [{ attribute: size, terms: size.terms, visible: true, usedForVariations: false }],
    });
    expect(completeness(p).missing).toContain("variation attribute");
  });
});
