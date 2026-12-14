import Papa from "papaparse";
import type { Product } from "./types";

/**
 * CSV catalog format (one row per product and per variation):
 *  - categories: "Parent > Child | Other"
 *  - images:     "https://a.png | https://b.png"
 *  - attributes: parents "Color*=Red|Blue; Size=S" (* = used for variations),
 *                variations "Color=Red; Size=S"
 *  - children:   grouped products, "SKU1 | SKU2"
 *  - meta:<key>: custom field values
 */
export const CSV_TYPES = ["simple", "variable", "grouped", "variation"] as const;
export type CsvType = (typeof CSV_TYPES)[number];

export const CSV_COLUMNS = [
  "type", "sku", "parent_sku", "name", "status", "description", "short_description",
  "regular_price", "sale_price", "manage_stock", "stock_quantity", "stock_status",
  "weight", "length", "width", "height", "categories", "images", "attributes", "children",
] as const;

export interface CsvAttribute {
  name: string;
  values: string[];
  variation: boolean;
}

export interface CsvRow {
  type: CsvType;
  sku: string;
  parentSku: string;
  name: string;
  status: string;
  description: string;
  shortDescription: string;
  regularPrice: string;
  salePrice: string;
  manageStock: string;
  stockQuantity: string;
  stockStatus: string;
  weight: string;
  length: string;
  width: string;
  height: string;
  categories: string[];
  images: string[];
  attributes: CsvAttribute[];
  children: string[];
  meta: Record<string, string>;
}

export interface ParsedCsvRow extends CsvRow {
  /** Column names that were present in the file (absent columns must not overwrite data). */
  present: Set<string>;
}

const list = (s: string | undefined) =>
  (s ?? "")
    .split("|")
    .map((x) => x.trim())
    .filter(Boolean);

export function formatAttributes(attrs: CsvAttribute[]): string {
  return attrs.map((a) => `${a.name}${a.variation ? "*" : ""}=${a.values.join("|")}`).join("; ");
}

export function parseAttributes(cell: string | undefined): CsvAttribute[] {
  return (cell ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const eq = part.indexOf("=");
      const rawName = (eq === -1 ? part : part.slice(0, eq)).trim();
      const variation = rawName.endsWith("*");
      return {
        name: variation ? rawName.slice(0, -1).trim() : rawName,
        values: list(eq === -1 ? "" : part.slice(eq + 1)),
        variation,
      };
    });
}

const emptyRow = (): CsvRow => ({
  type: "simple", sku: "", parentSku: "", name: "", status: "", description: "", shortDescription: "",
  regularPrice: "", salePrice: "", manageStock: "", stockQuantity: "", stockStatus: "",
  weight: "", length: "", width: "", height: "", categories: [], images: [], attributes: [], children: [], meta: {},
});

const v = (s: string | number | null | undefined) => (s == null ? "" : String(s));

export function productsToCsvRows(products: Product[], categoryPath: (categoryId: string) => string): CsvRow[] {
  const rows: CsvRow[] = [];
  for (const p of products) {
    rows.push({
      ...emptyRow(),
      type: p.type,
      sku: p.sku,
      name: p.name,
      status: p.status,
      description: p.description,
      shortDescription: p.shortDescription,
      regularPrice: v(p.regularPrice),
      salePrice: v(p.salePrice),
      manageStock: p.manageStock ? "1" : "0",
      stockQuantity: v(p.stockQuantity),
      stockStatus: p.stockStatus,
      weight: v(p.weight),
      length: v(p.length),
      width: v(p.width),
      height: v(p.height),
      categories: p.categories.map((c) => categoryPath(c.id)),
      images: p.images.map((i) => i.url),
      attributes: p.attributes.map((a) => ({
        name: a.attribute.name,
        values: a.terms.map((t) => t.name),
        variation: a.usedForVariations,
      })),
      children: p.children.map((c) => c.sku),
      meta: Object.fromEntries(p.customFields.map((f) => [f.key, f.value])),
    });
    for (const vr of p.variations) {
      rows.push({
        ...emptyRow(),
        type: "variation",
        sku: vr.sku,
        parentSku: p.sku,
        regularPrice: v(vr.regularPrice),
        salePrice: v(vr.salePrice),
        manageStock: vr.manageStock ? "1" : "0",
        stockQuantity: v(vr.stockQuantity),
        stockStatus: vr.stockStatus,
        weight: v(vr.weight),
        length: v(vr.length),
        width: v(vr.width),
        height: v(vr.height),
        images: vr.imageUrl ? [vr.imageUrl] : [],
        attributes: vr.options.map((o) => ({ name: o.attribute.name, values: [o.term.name], variation: true })),
      });
    }
  }
  return rows;
}

export function toCsv(rows: CsvRow[], metaKeys: string[]): string {
  const header = [...CSV_COLUMNS, ...metaKeys.map((k) => `meta:${k}`)];
  const data = rows.map((r) => [
    r.type, r.sku, r.parentSku, r.name, r.status, r.description, r.shortDescription,
    r.regularPrice, r.salePrice, r.manageStock, r.stockQuantity, r.stockStatus,
    r.weight, r.length, r.width, r.height,
    r.categories.join(" | "), r.images.join(" | "),
    r.type === "variation"
      ? r.attributes.map((a) => `${a.name}=${a.values[0] ?? ""}`).join("; ")
      : formatAttributes(r.attributes),
    r.children.join(" | "),
    ...metaKeys.map((k) => r.meta[k] ?? ""),
  ]);
  return Papa.unparse({ fields: header, data }, { newline: "\n" }) + "\n";
}

export function parseCsv(text: string): { rows: ParsedCsvRow[]; errors: { line: number; message: string }[] } {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  const fields = parsed.meta.fields ?? [];
  if (!fields.includes("sku")) return { rows: [], errors: [{ line: 1, message: "The CSV needs a sku column" }] };

  const present = new Set(fields);
  const rows: ParsedCsvRow[] = [];
  const errors: { line: number; message: string }[] = [];

  parsed.data.forEach((rec, i) => {
    const line = i + 2;
    const get = (k: string) => (rec[k] ?? "").trim();
    const type = (get("type") || "simple").toLowerCase();
    if (!CSV_TYPES.includes(type as CsvType)) return errors.push({ line, message: `Unknown type "${type}"` });
    if (!get("sku")) return errors.push({ line, message: "sku is required" });
    if (type === "variation" && !get("parent_sku")) {
      return errors.push({ line, message: "parent_sku is required for variations" });
    }

    const attributes = parseAttributes(rec.attributes).map((a) =>
      type === "variation" ? { ...a, variation: true } : a,
    );
    const meta: Record<string, string> = {};
    for (const f of fields) if (f.startsWith("meta:") && get(f)) meta[f.slice(5)] = get(f);

    rows.push({
      type: type as CsvType,
      sku: get("sku"),
      parentSku: get("parent_sku"),
      name: get("name"),
      status: get("status"),
      description: rec.description ?? "",
      shortDescription: rec.short_description ?? "",
      regularPrice: get("regular_price"),
      salePrice: get("sale_price"),
      manageStock: get("manage_stock"),
      stockQuantity: get("stock_quantity"),
      stockStatus: get("stock_status"),
      weight: get("weight"),
      length: get("length"),
      width: get("width"),
      height: get("height"),
      categories: list(rec.categories),
      images: list(rec.images),
      attributes,
      children: list(rec.children),
      meta,
      present,
    });
  });
  return { rows, errors };
}
