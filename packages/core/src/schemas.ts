import { z } from "zod";
import { slugifyOrHash } from "./slug";
import { CUSTOM_FIELD_TYPES, PRODUCT_STATUSES, PRODUCT_TYPES, STOCK_STATUSES } from "./types";

const emptyToNull = (v: unknown) => (v === "" || v === undefined ? null : v);

/** "12.5" → "12.50"; empty → null */
export const money = z.preprocess(
  emptyToNull,
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Must be a price like 19.99")
    .transform((s) => Number(s).toFixed(2))
    .nullable(),
);

const decimal = z.preprocess(
  emptyToNull,
  z.string().trim().regex(/^\d+(\.\d+)?$/, "Must be a number").nullable(),
);

const int = z.preprocess(
  emptyToNull,
  z.coerce.number().int().min(0).nullable(),
);

const bool = z.preprocess((v) => v === true || v === "true" || v === "on" || v === "1", z.boolean());

export const skuSchema = z
  .string()
  .trim()
  .min(1, "SKU is required")
  .max(64)
  .regex(/^[A-Za-z0-9._-]+$/, "Letters, digits, . _ - only");

export const imageInput = z.object({
  url: z.string().trim().url().refine((u) => /^https?:\/\//.test(u), "Must be an http(s) URL"),
  alt: z.string().trim().default(""),
});

export const productInput = z
  .object({
    type: z.enum(PRODUCT_TYPES),
    name: z.string().trim().min(1, "Name is required").max(200),
    slug: z.string().trim().optional(),
    sku: skuSchema,
    status: z.enum(PRODUCT_STATUSES).default("draft"),
    description: z.string().default(""),
    shortDescription: z.string().default(""),
    regularPrice: money.default(null),
    salePrice: money.default(null),
    manageStock: bool.default(false),
    stockQuantity: int.default(null),
    stockStatus: z.enum(STOCK_STATUSES).default("instock"),
    weight: decimal.default(null),
    length: decimal.default(null),
    width: decimal.default(null),
    height: decimal.default(null),
    images: z.array(imageInput).default([]),
    categoryIds: z.array(z.string()).default([]),
  })
  .transform((p) => ({ ...p, slug: slugifyOrHash(p.slug || p.name) }))
  .refine(
    (p) => p.salePrice === null || p.regularPrice === null || Number(p.salePrice) < Number(p.regularPrice),
    { message: "Sale price must be lower than regular price", path: ["salePrice"] },
  );
export type ProductInput = z.infer<typeof productInput>;

export const variationInput = z.object({
  sku: skuSchema,
  regularPrice: money.default(null),
  salePrice: money.default(null),
  manageStock: bool.default(false),
  stockQuantity: int.default(null),
  stockStatus: z.enum(STOCK_STATUSES).default("instock"),
  imageUrl: z.preprocess(emptyToNull, z.string().trim().url().refine((u) => /^https?:\/\//.test(u), "Must be an http(s) URL").nullable()).default(null),
})
  .refine(
    (p) => p.salePrice === null || p.regularPrice === null || Number(p.salePrice) < Number(p.regularPrice),
    { message: "Sale price must be lower than regular price", path: ["salePrice"] },
  );
export type VariationInput = z.infer<typeof variationInput>;

/** Relations sent by the product form (not covered by productInput). */
export const productRelationsInput = z.object({
  attributes: z
    .array(
      z.object({
        attributeId: z.string().min(1),
        termIds: z.array(z.string().min(1)).default([]),
        visible: z.boolean().default(true),
        usedForVariations: z.boolean().default(false),
      }),
    )
    .default([]),
  childIds: z.array(z.string().min(1)).default([]),
  customFields: z.record(z.string(), z.string()).default({}),
});

/** Identity fields of a variation row sent by the variations editor. */
export const variationRowRefs = z.object({
  id: z.string().min(1).nullable().default(null),
  termIds: z.array(z.string().min(1)).default([]),
});

export const attributeInput = z
  .object({ name: z.string().trim().min(1).max(60), slug: z.string().trim().optional() })
  .transform((a) => ({ ...a, slug: slugifyOrHash(a.slug || a.name) }))
  .refine((a) => a.slug.length > 0 && a.slug.length <= 28, {
    message: "Slug must be 1–28 characters (WooCommerce limit)",
    path: ["slug"],
  });

export const termInput = z
  .object({ name: z.string().trim().min(1).max(100), slug: z.string().trim().optional() })
  .transform((t) => ({ ...t, slug: slugifyOrHash(t.slug || t.name) }));

export const categoryInput = z
  .object({
    name: z.string().trim().min(1).max(100),
    slug: z.string().trim().optional(),
    description: z.string().default(""),
    parentId: z.preprocess(emptyToNull, z.string().nullable()).default(null),
  })
  .transform((c) => ({ ...c, slug: slugifyOrHash(c.slug || c.name) }));

export const customFieldDefInput = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{0,39}$/, "lowercase letters, digits and _ ; must start with a letter"),
  label: z.string().trim().min(1).max(60),
  type: z.enum(CUSTOM_FIELD_TYPES).default("text"),
  options: z.array(z.string().trim().min(1)).default([]),
});
