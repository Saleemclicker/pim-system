// Domain model of the PIM, independent of persistence and of WooCommerce.
// See GLOSSARY.md for the meaning of each term.

export const PRODUCT_TYPES = ["simple", "variable", "grouped"] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];

export const PRODUCT_STATUSES = ["draft", "publish", "private"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const STOCK_STATUSES = ["instock", "outofstock", "onbackorder"] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

export const SYNC_STATUSES = ["never", "synced", "pending", "error"] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export const CUSTOM_FIELD_TYPES = ["text", "number", "boolean", "select"] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

/** Decimal money value kept as a string ("19.99"), as WooCommerce does. */
export type Money = string;

export interface Term {
  id: string;
  name: string;
  slug: string;
  wooId: number | null;
}

export interface Attribute {
  id: string;
  name: string;
  slug: string;
  wooId: number | null;
  terms: Term[];
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  description: string;
  wooId: number | null;
}

export interface ProductImage {
  url: string;
  alt: string;
  /** WooCommerce media id once uploaded; reused so images are not re-sideloaded on each push. */
  wooId: number | null;
}

export interface Dimensions {
  weight: string | null;
  length: string | null;
  width: string | null;
  height: string | null;
}

export interface StockInfo {
  manageStock: boolean;
  stockQuantity: number | null;
  stockStatus: StockStatus;
}

/** An Attribute as used on one Product: which Terms are selected and how. */
export interface ProductAttribute {
  attribute: Pick<Attribute, "id" | "name" | "slug" | "wooId">;
  terms: Term[];
  visible: boolean;
  usedForVariations: boolean;
}

/** One Term per variation Attribute. */
export interface VariationOption {
  attribute: Pick<Attribute, "id" | "name" | "slug" | "wooId">;
  term: Term;
}

export interface Variation extends Dimensions, StockInfo {
  id: string;
  sku: string;
  regularPrice: Money | null;
  salePrice: Money | null;
  imageUrl: string | null;
  imageWooId: number | null;
  options: VariationOption[];
  wooId: number | null;
}

export interface CustomFieldValue {
  key: string;
  value: string;
}

export interface Product extends Dimensions, StockInfo {
  id: string;
  type: ProductType;
  name: string;
  slug: string;
  sku: string;
  status: ProductStatus;
  description: string;
  shortDescription: string;
  regularPrice: Money | null;
  salePrice: Money | null;
  images: ProductImage[];
  categories: Pick<Category, "id" | "name" | "wooId">[];
  attributes: ProductAttribute[];
  variations: Variation[];
  /** Grouped products only: the linked child products. */
  children: { id: string; sku: string; wooId: number | null }[];
  customFields: CustomFieldValue[];
  wooId: number | null;
}
