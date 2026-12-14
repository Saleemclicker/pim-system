import type { Attribute, Money, Product, Term, Variation, VariationOption } from "./types";

/** Cartesian product of the given axes. Empty input or any empty axis → []. */
export function cartesian<T>(axes: T[][]): T[][] {
  if (axes.length === 0 || axes.some((a) => a.length === 0)) return [];
  return axes.reduce<T[][]>(
    (acc, axis) => acc.flatMap((combo) => axis.map((v) => [...combo, v])),
    [[]],
  );
}

/** Stable identity for a set of options, independent of order. */
export function optionKey(options: Pick<VariationOption, "attribute" | "term">[]): string {
  return options
    .map((o) => `${o.attribute.id}=${o.term.id}`)
    .sort()
    .join("&");
}

export interface VariationSelection {
  attribute: Pick<Attribute, "id" | "name" | "slug" | "wooId">;
  terms: Term[];
}

export interface VariationDraft {
  id: string | null;
  sku: string;
  regularPrice: Money | null;
  options: VariationOption[];
  isNew: boolean;
}

/**
 * Builds one variation per combination of the selected terms. Existing variations whose option
 * set matches a combination are kept as-is (isNew=false); the rest are new drafts.
 */
export function generateVariations(input: {
  baseSku: string;
  basePrice: Money | null;
  selections: VariationSelection[];
  existing: Pick<Variation, "id" | "sku" | "regularPrice" | "options">[];
}): VariationDraft[] {
  const byKey = new Map(input.existing.map((v) => [optionKey(v.options), v]));
  const axes = input.selections.map((s) => s.terms.map((term) => ({ attribute: s.attribute, term })));

  return cartesian(axes).map((options) => {
    const found = byKey.get(optionKey(options));
    if (found) {
      return { id: found.id, sku: found.sku, regularPrice: found.regularPrice, options, isNew: false };
    }
    const suffix = options.map((o) => o.term.slug.toUpperCase()).join("-");
    return {
      id: null,
      sku: `${input.baseSku}-${suffix}`,
      regularPrice: input.basePrice,
      options,
      isNew: true,
    };
  });
}

export interface VariationIssue {
  variationId: string;
  sku: string;
  message: string;
}

/**
 * Variations whose options no longer match the product's variation attributes
 * (ticked "used for variations" with selected terms). Empty for non-variable products.
 */
export function variationIssues(p: Pick<Product, "type" | "attributes" | "variations">): VariationIssue[] {
  if (p.type !== "variable") return [];
  const axes = p.attributes.filter((a) => a.usedForVariations);
  const issues: VariationIssue[] = [];
  const seen = new Map<string, string>(); // optionKey -> sku
  for (const v of p.variations) {
    const add = (message: string) => issues.push({ variationId: v.id, sku: v.sku, message });
    const counts = new Map<string, number>();
    for (const o of v.options) {
      counts.set(o.attribute.id, (counts.get(o.attribute.id) ?? 0) + 1);
      const axis = axes.find((a) => a.attribute.id === o.attribute.id);
      if (!axis) {
        const onProduct = p.attributes.some((a) => a.attribute.id === o.attribute.id);
        add(onProduct ? `${o.attribute.name} is not used for variations` : `${o.attribute.name} is no longer on the product`);
      } else if (!axis.terms.some((t) => t.id === o.term.id)) {
        add(`"${o.term.name}" is not a selected ${axis.attribute.name} term`);
      }
    }
    for (const axis of axes) {
      const n = counts.get(axis.attribute.id) ?? 0;
      if (n === 0) add(`no ${axis.attribute.name} selected`);
      if (n > 1) add(`more than one ${axis.attribute.name}`);
    }
    const key = optionKey(v.options);
    const twin = seen.get(key);
    if (twin !== undefined) add(`same options as ${twin}`);
    else seen.set(key, v.sku);
  }
  return issues;
}
