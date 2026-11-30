import { describe, expect, it } from "vitest";
import { customFieldValueError } from "./custom-fields";

const def = (type: string, options: string[] = []) => ({ label: "F", type, options });

describe("customFieldValueError", () => {
  it("treats empty as valid for every type", () => {
    for (const t of ["text", "number", "boolean", "select"]) expect(customFieldValueError(def(t, ["A"]), "  ")).toBeNull();
  });
  it("validates numbers", () => {
    expect(customFieldValueError(def("number"), "12")).toBeNull();
    expect(customFieldValueError(def("number"), "-1.5")).toBeNull();
    expect(customFieldValueError(def("number"), "abc")).toMatch(/must be a number/);
  });
  it("validates booleans", () => {
    expect(customFieldValueError(def("boolean"), "yes")).toBeNull();
    expect(customFieldValueError(def("boolean"), "no")).toBeNull();
    expect(customFieldValueError(def("boolean"), "true")).toMatch(/yes or no/);
  });
  it("validates select options", () => {
    expect(customFieldValueError(def("select", ["A", "B"]), "A")).toBeNull();
    expect(customFieldValueError(def("select", ["A", "B"]), "C")).toMatch(/one of: A, B/);
  });
  it("limits text length", () => {
    expect(customFieldValueError(def("text"), "x".repeat(1000))).toBeNull();
    expect(customFieldValueError(def("text"), "x".repeat(1001))).toMatch(/at most 1000/);
  });
});
