import type { Attribute, Money, Term, Variation, VariationOption } from "./types";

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
