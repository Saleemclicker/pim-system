import type { Attribute, Product, Term, Variation } from "./types";

export const term = (name: string, wooId: number | null = null): Term => ({
  id: `t-${name.toLowerCase()}`,
  name,
  slug: name.toLowerCase(),
  wooId,
});

export const color: Attribute = {
  id: "a-color",
  name: "Color",
  slug: "color",
  wooId: 1,
  terms: [term("Red", 11), term("Blue", 12)],
};

export const size: Attribute = {
  id: "a-size",
  name: "Size",
  slug: "size",
  wooId: 2,
  terms: [term("S", 21), term("M", 22), term("L", 23)],
};

export function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: "p1",
    type: "simple",
    name: "Coffee Mug",
    slug: "coffee-mug",
    sku: "MUG-1",
    status: "publish",
    description: "A ceramic mug.",
    shortDescription: "Mug",
    regularPrice: "12.50",
    salePrice: null,
    manageStock: true,
    stockQuantity: 10,
    stockStatus: "instock",
    weight: "0.4",
    length: "10",
    width: "8",
    height: "12",
    images: [{ url: "https://example.com/mug.jpg", alt: "Mug", wooId: null }],
    categories: [{ id: "c1", name: "Kitchen", wooId: 5 }],
    attributes: [],
    variations: [],
    children: [],
    customFields: [],
    wooId: null,
    ...overrides,
  };
}

export function makeVariation(overrides: Partial<Variation> = {}): Variation {
  return {
    id: "v1",
    sku: "TEE-RED-S",
    regularPrice: "20.00",
    salePrice: null,
    manageStock: false,
    stockQuantity: null,
    stockStatus: "instock",
    weight: null,
    length: null,
    width: null,
    height: null,
    imageUrl: null,
    imageWooId: null,
    options: [
      { attribute: color, term: color.terms[0]! },
      { attribute: size, term: size.terms[0]! },
    ],
    wooId: null,
    ...overrides,
  };
}
