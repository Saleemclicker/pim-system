import { describe, expect, it } from "vitest";
import { slugify } from "./slug";

describe("slugify", () => {
  it("lowercases, strips accents and collapses separators", () => {
    expect(slugify("  Café  Crème — T-Shirt! ")).toBe("cafe-creme-t-shirt");
    expect(slugify("XL")).toBe("xl");
    expect(slugify("---")).toBe("");
  });
});
