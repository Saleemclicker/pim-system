import { describe, expect, it } from "vitest";
import { formatAttributes, parseAttributes, parseCsv, productsToCsvRows, toCsv } from "./csv";
import { color, makeProduct, makeVariation, size } from "./test-fixtures";

describe("attribute cell format", () => {
  it("round-trips parent attributes with variation flags", () => {
    const attrs = [
      { name: "Color", values: ["Red", "Blue"], variation: true },
      { name: "Size", values: ["S"], variation: false },
    ];
    expect(formatAttributes(attrs)).toBe("Color*=Red|Blue; Size=S");
    expect(parseAttributes("Color*=Red|Blue; Size=S")).toEqual(attrs);
    expect(parseAttributes("  ")).toEqual([]);
  });
});

describe("productsToCsvRows + toCsv + parseCsv", () => {
  const paths = new Map([["c1", "Home > Kitchen"]]);
  const products = [
    makeProduct({ customFields: [{ key: "brand", value: "Acme, Inc." }], categories: [{ id: "c1", name: "Kitchen", wooId: 5 }] }),
    makeProduct({
      id: "p2",
      type: "variable",
      sku: "TEE",
      name: "Tee",
      regularPrice: null,
      attributes: [{ attribute: color, terms: color.terms, visible: true, usedForVariations: true }],
      variations: [makeVariation({ sku: "TEE-RED-S", options: [{ attribute: color, term: color.terms[0]! }, { attribute: size, term: size.terms[0]! }] })],
    }),
  ];

  it("emits one row per product and per variation", () => {
    const rows = productsToCsvRows(products, (id) => paths.get(id) ?? id);
    expect(rows.map((r) => [r.type, r.sku, r.parentSku])).toEqual([
      ["simple", "MUG-1", ""],
      ["variable", "TEE", ""],
      ["variation", "TEE-RED-S", "TEE"],
    ]);
    expect(rows[0]!.categories).toEqual(["Home > Kitchen"]);
    expect(rows[2]!.attributes).toEqual([
      { name: "Color", values: ["Red"], variation: true },
      { name: "Size", values: ["S"], variation: true },
    ]);
  });

  it("serialises with quoting and parses back to the same rows", () => {
    const rows = productsToCsvRows(products, (id) => paths.get(id) ?? id);
    const text = toCsv(rows, ["brand"]);
    expect(text.split("\n")[0]).toBe(
      "type,sku,parent_sku,name,status,description,short_description,regular_price,sale_price,manage_stock,stock_quantity,stock_status,weight,length,width,height,categories,images,attributes,children,meta:brand",
    );
    expect(text).toContain('"Acme, Inc."');
    const parsed = parseCsv(text);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toEqual(rows.map((r) => ({ ...r, present: expect.any(Set) })));
  });

  it("accepts partial columns and reports which ones were present", () => {
    const { rows, errors } = parseCsv("type,sku,name,regular_price\nsimple,A1,Thing,5\n");
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ type: "simple", sku: "A1", name: "Thing", regularPrice: "5" });
    expect([...rows[0]!.present].sort()).toEqual(["name", "regular_price", "sku", "type"]);
  });

  it("reports row errors with line numbers", () => {
    const { rows, errors } = parseCsv("type,sku,name\nwidget,A,X\nsimple,,Y\nvariation,V1,\n");
    expect(rows).toHaveLength(0);
    expect(errors).toEqual([
      { line: 2, message: 'Unknown type "widget"' },
      { line: 3, message: "sku is required" },
      { line: 4, message: "parent_sku is required for variations" },
    ]);
  });

  it("requires a sku column", () => {
    expect(parseCsv("name\nX\n").errors[0]!.message).toMatch(/sku/);
  });
});
