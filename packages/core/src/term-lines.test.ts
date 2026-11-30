import { describe, expect, it } from "vitest";
import { parseTermLines } from "./term-lines";

describe("parseTermLines", () => {
  it("treats commas as part of the name, one term per line", () => {
    const { terms, problems } = parseTermLines("Salt, Pepper\n5,5 cm\r\nXL");
    expect(problems).toEqual([]);
    expect(terms.map((t) => t.name)).toEqual(["Salt, Pepper", "5,5 cm", "XL"]);
  });
  it("supports Old => New renames", () => {
    const { terms } = parseTermLines("Navi => Navy\nRed");
    expect(terms[0]).toEqual({ name: "Navy", slug: "navy", renameFrom: "navi" });
    expect(terms[1]).toEqual({ name: "Red", slug: "red" });
  });
  it("reports invalid and duplicate lines instead of dropping them", () => {
    const { terms, problems } = parseTermLines(`${"x".repeat(101)}\nRed\nred`);
    expect(terms.map((t) => t.name)).toEqual(["Red"]);
    expect(problems).toHaveLength(2);
    expect(problems[1]).toMatch(/listed twice/);
  });
  it("keeps non-Latin terms distinct", () => {
    const { terms, problems } = parseTermLines("红色\n蓝色");
    expect(problems).toEqual([]);
    expect(new Set(terms.map((t) => t.slug)).size).toBe(2);
  });
});
