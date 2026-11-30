import { describe, expect, it } from "vitest";
import { cartesian, generateVariations, optionKey } from "./variations";
import { color, makeVariation, size } from "./test-fixtures";

describe("cartesian", () => {
  it("returns every combination in attribute order", () => {
    expect(cartesian<number | string>([[1, 2], ["a", "b", "c"]])).toHaveLength(6);
    expect(cartesian<number | string>([[1, 2], ["a"]])).toEqual([
      [1, "a"],
      [2, "a"],
    ]);
  });
  it("returns [] when any axis is empty or there are no axes", () => {
    expect(cartesian([[1], []])).toEqual([]);
    expect(cartesian([])).toEqual([]);
  });
});

describe("generateVariations", () => {
  const selections = [
    { attribute: color, terms: color.terms },
    { attribute: size, terms: size.terms },
  ];

  it("creates one draft per combination with derived SKU and base price", () => {
    const drafts = generateVariations({ baseSku: "TEE", basePrice: "20.00", selections, existing: [] });
    expect(drafts).toHaveLength(6);
    expect(drafts[0]).toMatchObject({ sku: "TEE-RED-S", regularPrice: "20.00", isNew: true });
    expect(drafts.map((d) => d.sku)).toContain("TEE-BLUE-L");
  });

  it("keeps existing variations (same option set) and only adds the missing ones", () => {
    const existing = [makeVariation({ id: "keep", sku: "CUSTOM", regularPrice: "25.00" })];
    const drafts = generateVariations({ baseSku: "TEE", basePrice: "20.00", selections, existing });
    expect(drafts).toHaveLength(6);
    const kept = drafts.find((d) => d.sku === "CUSTOM");
    expect(kept).toMatchObject({ id: "keep", isNew: false, regularPrice: "25.00" });
    expect(drafts.filter((d) => d.isNew)).toHaveLength(5);
  });

  it("optionKey is order-independent", () => {
    const v = makeVariation();
    expect(optionKey(v.options)).toBe(optionKey([...v.options].reverse()));
  });
});
