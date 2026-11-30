import { describe, expect, it } from "vitest";
import { slugify, slugifyOrHash } from "./slug";

describe("slugify", () => {
  it("lowercases, strips accents and collapses separators", () => {
    expect(slugify("  Café  Crème — T-Shirt! ")).toBe("cafe-creme-t-shirt");
    expect(slugify("XL")).toBe("xl");
    expect(slugify("---")).toBe("");
  });
});

describe("slugifyOrHash", () => {
  it("matches slugify when the name has Latin letters or digits", () => {
    expect(slugifyOrHash("Navy Blue")).toBe("navy-blue");
  });
  it("never returns an empty slug for non-Latin names, and distinct names stay distinct", () => {
    const [red, blue, arabic] = ["红色", "蓝色", "أحمر"].map(slugifyOrHash);
    expect(red).toMatch(/^n-[a-z0-9]+$/);
    expect(new Set([red, blue, arabic]).size).toBe(3);
    expect(slugifyOrHash("红色")).toBe(red);
  });
  it("stays empty only for blank input", () => {
    expect(slugifyOrHash("   ")).toBe("");
  });
});