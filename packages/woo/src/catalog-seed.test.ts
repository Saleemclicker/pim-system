import { slugify } from "@pim/core";
import { describe, expect, it } from "vitest";
import { variationWrites } from "./catalog-seed";
import { DEMO_CATALOG } from "./demo-catalog";

describe("catalog seed helpers", () => {
  it("slugify matches the lowercase term slugs the E2E catalog relies on", () => {
    for (const t of ["Red", "Blue", "S", "M"]) expect(slugify(t)).toBe(t.toLowerCase());
    expect(slugify("Red")).toBe("red");
    expect(slugify("S")).toBe("s");
  });

  it("builds color-outer, size-inner variation writes with SKU and price", () => {
    const color = [{ id: "c1", slug: "red" }, { id: "c2", slug: "blue" }];
    const size = [{ id: "s1", slug: "s" }, { id: "s2", slug: "m" }];
    const writes = variationWrites("E2E-TEE", [color, size], new Map([["c1&s2", "existing-id"]]), ([c]) =>
      c === "red" ? "20.00" : "22.00",
    );
    expect(writes.map((w) => w.sku)).toEqual(["E2E-TEE-RED-S", "E2E-TEE-RED-M", "E2E-TEE-BLUE-S", "E2E-TEE-BLUE-M"]);
    expect(writes.map((w) => w.regularPrice)).toEqual(["20.00", "20.00", "22.00", "22.00"]);
    expect(writes[1]).toMatchObject({ id: "existing-id", termIds: ["c1", "s2"] });
    expect(writes[0]!.id).toBeNull();
  });

  it("leaves the price null when no price function is given", () => {
    const writes = variationWrites("X", [[{ id: "a", slug: "a" }]], new Map());
    expect(writes).toEqual([{ id: null, sku: "X-A", regularPrice: null, termIds: ["a"] }]);
  });
});

describe("DEMO_CATALOG spec invariants", () => {
  it("lists category parents before children", () => {
    const seen = new Set<string>();
    for (const c of DEMO_CATALOG.categories) {
      if (c.parent) expect(seen.has(c.parent)).toBe(true);
      seen.add(c.key);
    }
  });

  it("lists grouped children before the grouped product", () => {
    const seen = new Set<string>();
    for (const p of DEMO_CATALOG.products) {
      for (const k of p.children ?? []) expect(seen.has(k)).toBe(true);
      seen.add(p.key);
    }
  });

  it("keeps attribute slugs at most 28 characters", () => {
    for (const a of DEMO_CATALOG.attributes) expect(a.slug.length).toBeLessThanOrEqual(28);
  });

  it("references only known categories and attributes, and yields 12 variations", () => {
    const cats = new Set(DEMO_CATALOG.categories.map((c) => c.key));
    const attrs = new Map(DEMO_CATALOG.attributes.map((a) => [a.key, a.terms.length]));
    let variations = 0;
    for (const p of DEMO_CATALOG.products) {
      for (const c of p.categories ?? []) expect(cats.has(c)).toBe(true);
      if (p.fields.type === "variable") {
        variations += (p.variationAttributes ?? []).reduce((n, k) => n * attrs.get(k)!, 1);
      }
    }
    expect(variations).toBe(12);
  });
});
