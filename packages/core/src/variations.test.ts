import { describe, expect, it } from "vitest";
import { cartesian, generateVariations, optionKey, variationIssues } from "./variations";
import { color, makeProduct, makeVariation, size } from "./test-fixtures";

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

describe("variationIssues", () => {
  const axes = (colorTerms = color.terms, sizeUsed = true) => [
    { attribute: color, terms: colorTerms, visible: true, usedForVariations: true },
    { attribute: size, terms: size.terms, visible: true, usedForVariations: sizeUsed },
  ];
  const blueS = makeVariation({
    id: "v2",
    sku: "TEE-BLUE-S",
    options: [{ attribute: color, term: color.terms[1]! }, { attribute: size, term: size.terms[0]! }],
  });
  const base = { type: "variable" as const, attributes: axes(), variations: [makeVariation(), blueS] };

  it("is empty for a consistent product", () => {
    expect(variationIssues(makeProduct(base))).toEqual([]);
  });
  it("is empty for non-variable products", () => {
    expect(variationIssues(makeProduct({ ...base, type: "simple" }))).toEqual([]);
  });
  it("flags a term deselected on the product", () => {
    const issues = variationIssues(makeProduct({ ...base, attributes: axes([color.terms[0]!]) }));
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toContain('"Blue" is not a selected Color term');
  });
  it("flags an attribute no longer used for variations", () => {
    const issues = variationIssues(makeProduct({ ...base, attributes: axes(color.terms, false) }));
    expect(issues.map((i) => i.message)).toContain("Size is not used for variations");
  });
  it("flags an attribute removed from the product", () => {
    const issues = variationIssues(
      makeProduct({ ...base, attributes: [{ attribute: color, terms: color.terms, visible: true, usedForVariations: true }] }),
    );
    expect(issues.map((i) => i.message)).toContain("Size is no longer on the product");
  });
  it("flags a variation missing an option", () => {
    const v = makeVariation({ options: [{ attribute: color, term: color.terms[0]! }] });
    const issues = variationIssues(makeProduct({ ...base, variations: [v] }));
    expect(issues.map((i) => i.message)).toEqual(["no Size selected"]);
  });
  it("flags duplicate option sets", () => {
    const twin = makeVariation({ id: "v3", sku: "DUP" });
    const issues = variationIssues(makeProduct({ ...base, variations: [makeVariation(), twin] }));
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toBe("same options as TEE-RED-S");
  });
});
