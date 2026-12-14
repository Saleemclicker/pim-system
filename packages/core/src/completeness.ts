import type { Product } from "./types";
import { variationIssues } from "./variations";

export interface CompletenessResult {
  /** 0–100, rounded */
  score: number;
  /** Human-readable names of the failing checks, in a stable order. */
  missing: string[];
}

const filled = (s: string | null | undefined) => !!s && s.trim().length > 0;

/**
 * Data-quality score of a Product. A `publish` product must be 100% complete to be pushed.
 */
export function completeness(p: Product): CompletenessResult {
  const checks: [string, boolean][] = [
    ["name", filled(p.name)],
    ["sku", filled(p.sku)],
    ["description", filled(p.description)],
    ["image", p.images.some((i) => filled(i.url))],
    ["category", p.categories.length > 0],
  ];

  if (p.type === "simple") {
    checks.push(["price", filled(p.regularPrice)]);
  } else if (p.type === "variable") {
    checks.push(["variation attribute", p.attributes.some((a) => a.usedForVariations && a.terms.length > 0)]);
    checks.push(["variations", p.variations.length > 0]);
    checks.push(["variation prices", p.variations.every((v) => filled(v.regularPrice))]);
    checks.push(["variation options", variationIssues(p).length === 0]);
  } else {
    checks.push(["linked products", p.children.length > 0]);
  }

  const missing = checks.filter(([, ok]) => !ok).map(([name]) => name);
  const score = Math.round(((checks.length - missing.length) / checks.length) * 100);
  return { score, missing };
}
