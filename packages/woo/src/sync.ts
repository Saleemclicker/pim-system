import { completeness, type Category } from "@pim/core";
import { loadProduct, type PrismaClient } from "@pim/db";
import { WooClient, WooError, type WooCallLog } from "./client";
import {
  MappingError,
  staleMetaKeys,
  toWooAttribute,
  toWooCategory,
  toWooProduct,
  toWooTerm,
  toWooVariation,
  type WooVariationBody,
} from "./mappers";

export interface SyncContext {
  prisma: PrismaClient;
  woo: WooClient;
}

export interface SyncResult {
  ok: boolean;
  wooId: number | null;
  error: string | null;
}

type EntityType = "product" | "variation" | "category" | "attribute" | "term" | "import";

const MAX_LOG_BODY = 20_000;
const clip = (v: unknown) => {
  if (v == null) return null;
  const s = JSON.stringify(v);
  return s.length > MAX_LOG_BODY ? s.slice(0, MAX_LOG_BODY) + "…(truncated)" : s;
};

/** A client whose calls are written to SyncLog, tagged with the entity being synced. */
export function loggedClient(ctx: SyncContext, entityType: EntityType, entityId: string | null, entityLabel: string | null) {
  return ctx.woo.withLogger(async (c: WooCallLog) => {
    await ctx.prisma.syncLog.create({
      data: {
        entityType,
        entityId,
        entityLabel,
        method: c.method,
        path: c.path,
        httpStatus: c.httpStatus,
        ok: c.ok,
        durationMs: c.durationMs,
        request: clip(c.request),
        response: clip(c.response),
        error: c.error,
      },
    });
  });
}

const errorMessage = (e: unknown) =>
  e instanceof WooError || e instanceof MappingError || e instanceof Error ? e.message : String(e);

const isNotFound = (e: unknown) => e instanceof WooError && (e.status === 404 || e.code.endsWith("invalid_id"));

// ───────────────────────────── Categories ─────────────────────────────

export async function syncCategory(ctx: SyncContext, categoryId: string, seen = new Set<string>()): Promise<number> {
  if (seen.has(categoryId)) throw new MappingError("Category tree contains a cycle");
  seen.add(categoryId);
  const cat = await ctx.prisma.category.findUniqueOrThrow({ where: { id: categoryId } });
  const woo = loggedClient(ctx, "category", cat.id, cat.name);
  try {
    let parentWooId: number | null = null;
    if (cat.parentId) {
      const parent = await ctx.prisma.category.findUniqueOrThrow({ where: { id: cat.parentId } });
      parentWooId = parent.wooId ?? (await syncCategory(ctx, parent.id, seen));
    }
    const body = toWooCategory(cat as Category, parentWooId);
    let wooId = cat.wooId;
    if (wooId != null) {
      try {
        await woo.put(`products/categories/${wooId}`, body);
      } catch (e) {
        if (!isNotFound(e)) throw e;
        wooId = null;
      }
    }
    if (wooId == null) {
      // WooCommerce silently suffixes duplicate slugs ("x-2"), so adopt an existing category first.
      const [bySlug] = await woo.get<{ id: number }[]>("products/categories", { slug: cat.slug });
      if (bySlug) {
        wooId = bySlug.id;
        await woo.put(`products/categories/${wooId}`, body);
      }
    }
    if (wooId == null) {
      try {
        wooId = (await woo.post<{ id: number }>("products/categories", body)).id;
      } catch (e) {
        // Same slug already in WooCommerce → adopt it (PIM is master, so overwrite).
        if (e instanceof WooError && e.code === "term_exists" && e.resourceId) {
          wooId = e.resourceId;
          await woo.put(`products/categories/${wooId}`, body);
        } else throw e;
      }
    }
    await ctx.prisma.category.update({ where: { id: cat.id }, data: { wooId, syncStatus: "synced", syncError: null } });
    return wooId;
  } catch (e) {
    await ctx.prisma.category.update({ where: { id: cat.id }, data: { syncStatus: "error", syncError: errorMessage(e) } });
    throw e;
  }
}

export async function deleteCategoryRemote(ctx: SyncContext, cat: { id: string; name: string; wooId: number | null }) {
  if (cat.wooId == null) return;
  await loggedClient(ctx, "category", cat.id, cat.name)
    .delete(`products/categories/${cat.wooId}`, { force: true })
    .catch((e) => {
      if (!isNotFound(e)) throw e;
    });
}

// ───────────────────────────── Attributes + terms ─────────────────────────────

interface WooAttribute {
  id: number;
  name: string;
  slug: string;
}
interface WooTerm {
  id: number;
  name: string;
  slug: string;
}

/** Pushes the attribute and all its terms; removes WooCommerce terms that no longer exist in the PIM. */
export async function syncAttribute(ctx: SyncContext, attributeId: string): Promise<number> {
  const attr = await ctx.prisma.attribute.findUniqueOrThrow({
    where: { id: attributeId },
    include: { terms: { orderBy: { position: "asc" } } },
  });
  const woo = loggedClient(ctx, "attribute", attr.id, attr.name);
  try {
    const body = toWooAttribute(attr);
    let wooId = attr.wooId;
    if (wooId != null) {
      try {
        await woo.put(`products/attributes/${wooId}`, body);
      } catch (e) {
        if (!isNotFound(e)) throw e;
        wooId = null;
      }
    }
    if (wooId == null) {
      const existing = (await woo.get<WooAttribute[]>("products/attributes")).find(
        (a) => a.slug === `pa_${attr.slug}` || a.slug === attr.slug,
      );
      if (existing) {
        wooId = existing.id;
        await woo.put(`products/attributes/${wooId}`, body);
      } else {
        wooId = (await woo.post<WooAttribute>("products/attributes", body)).id;
      }
    }
    await ctx.prisma.attribute.update({ where: { id: attr.id }, data: { wooId } });

    // Terms
    const termsPath = `products/attributes/${wooId}/terms`;
    const remote = await woo.getAll<WooTerm>(termsPath);
    const keep = new Set<number>();
    for (const [i, t] of attr.terms.entries()) {
      const tb = toWooTerm(t, i);
      let tid = t.wooId != null && remote.some((r) => r.id === t.wooId) ? t.wooId : null;
      tid ??= remote.find((r) => r.slug === t.slug)?.id ?? null;
      if (tid != null) {
        await woo.put(`${termsPath}/${tid}`, tb);
      } else {
        try {
          tid = (await woo.post<WooTerm>(termsPath, tb)).id;
        } catch (e) {
          if (e instanceof WooError && e.code === "term_exists" && e.resourceId) {
            tid = e.resourceId;
            await woo.put(`${termsPath}/${tid}`, tb);
          } else throw e;
        }
      }
      keep.add(tid);
      if (tid !== t.wooId) await ctx.prisma.attributeTerm.update({ where: { id: t.id }, data: { wooId: tid } });
    }
    for (const r of remote) {
      if (!keep.has(r.id)) await woo.delete(`${termsPath}/${r.id}`, { force: true });
    }

    await ctx.prisma.attribute.update({ where: { id: attr.id }, data: { syncStatus: "synced", syncError: null } });
    return wooId;
  } catch (e) {
    await ctx.prisma.attribute.update({ where: { id: attr.id }, data: { syncStatus: "error", syncError: errorMessage(e) } });
    throw e;
  }
}

export async function deleteAttributeRemote(ctx: SyncContext, attr: { id: string; name: string; wooId: number | null }) {
  if (attr.wooId == null) return;
  await loggedClient(ctx, "attribute", attr.id, attr.name)
    .delete(`products/attributes/${attr.wooId}`, { force: true })
    .catch((e) => {
      if (!isNotFound(e)) throw e;
    });
}

// ───────────────────────────── Products ─────────────────────────────

interface WooProductResponse {
  id: number;
  images: { id: number; src: string }[];
  meta_data?: { key: string; value: unknown }[];
}
interface WooVariationResponse {
  id: number;
  sku: string;
  image?: { id: number } | null;
  error?: { code: string; message: string };
}

async function ensureDependencies(ctx: SyncContext, productId: string, seen: Set<string>) {
  const p = await loadProduct(ctx.prisma, productId);
  if (!p) throw new Error(`Product ${productId} not found`);
  // Categories/attributes that are new OR have unpushed changes (pending/error) are pushed first.
  const staleCats = await ctx.prisma.category.findMany({
    where: { id: { in: p.categories.map((c) => c.id) }, OR: [{ wooId: null }, { syncStatus: { not: "synced" } }] },
    select: { id: true },
  });
  for (const c of staleCats) await syncCategory(ctx, c.id);

  const attrIds = new Set<string>();
  for (const a of p.attributes) {
    if (a.attribute.wooId == null || a.terms.some((t) => t.wooId == null)) attrIds.add(a.attribute.id);
  }
  for (const v of p.variations) {
    for (const o of v.options) if (o.attribute.wooId == null || o.term.wooId == null) attrIds.add(o.attribute.id);
  }
  const usedAttrIds = [...new Set([...p.attributes.map((a) => a.attribute.id), ...p.variations.flatMap((v) => v.options.map((o) => o.attribute.id))])];
  const staleAttrs = await ctx.prisma.attribute.findMany({
    where: { id: { in: usedAttrIds }, syncStatus: { not: "synced" } },
    select: { id: true },
  });
  for (const a of staleAttrs) attrIds.add(a.id);
  for (const id of attrIds) await syncAttribute(ctx, id);

  if (p.type === "grouped") {
    for (const c of p.children) {
      if (c.wooId == null) {
        const r = await syncProduct(ctx, c.id, seen);
        if (!r.ok) throw new MappingError(`Linked product ${c.sku} failed to sync: ${r.error}`);
      }
    }
  }
}

async function upsertProduct(woo: WooClient, wooId: number | null, sku: string, body: unknown): Promise<WooProductResponse> {
  if (wooId != null) {
    try {
      return await woo.put<WooProductResponse>(`products/${wooId}`, body);
    } catch (e) {
      if (!isNotFound(e)) throw e;
    }
  }
  const [bySku] = await woo.get<WooProductResponse[]>("products", { sku, status: "any" });
  if (bySku) return woo.put<WooProductResponse>(`products/${bySku.id}`, body);
  return woo.post<WooProductResponse>("products", body);
}

async function syncVariations(ctx: SyncContext, woo: WooClient, productId: string, parentWooId: number) {
  const p = await loadProduct(ctx.prisma, productId);
  if (!p) return;
  const base = `products/${parentWooId}/variations`;
  const remote = await woo.getAll<{ id: number; sku: string }>(base);
  const remoteIds = new Set(remote.map((r) => r.id));
  const remoteBySku = new Map(remote.map((r) => [r.sku, r.id]));

  const create: WooVariationBody[] = [];
  const update: WooVariationBody[] = [];
  const keep = new Set<number>();
  for (const v of p.variations) {
    const known = v.wooId != null && remoteIds.has(v.wooId) ? v.wooId : remoteBySku.get(v.sku) ?? null;
    const body = toWooVariation({ ...v, wooId: known });
    if (known != null) {
      keep.add(known);
      update.push(body);
    } else {
      create.push(body);
    }
  }
  const del = remote.filter((r) => !keep.has(r.id)).map((r) => r.id);
  if (create.length + update.length + del.length === 0) return;

  const res = await woo.post<{ create?: WooVariationResponse[]; update?: WooVariationResponse[] }>(`${base}/batch`, {
    create,
    update,
    delete: del,
  });
  const results = [...(res.create ?? []), ...(res.update ?? [])];
  const failures = results.filter((r) => r.error);
  for (const r of results) {
    if (r.error || !r.sku) continue;
    await ctx.prisma.variation.updateMany({
      where: { productId, sku: r.sku },
      data: { wooId: r.id, imageWooId: r.image?.id ?? null },
    });
  }
  if (failures.length) {
    throw new WooError(
      `Variation errors: ${failures.map((f) => `${f.error!.code}: ${f.error!.message}`).join("; ")}`,
      400,
      "variation_batch_error",
    );
  }
}

/**
 * Pushes one Product (and its Variations) to WooCommerce. Never throws: the outcome is written to
 * the product's syncStatus/syncError and returned.
 */
export async function syncProduct(ctx: SyncContext, productId: string, seen = new Set<string>()): Promise<SyncResult> {
  if (seen.has(productId)) return { ok: false, wooId: null, error: "Grouped product cycle" };
  seen.add(productId);

  const initial = await loadProduct(ctx.prisma, productId);
  if (!initial) return { ok: false, wooId: null, error: "Product not found" };
  const woo = loggedClient(ctx, "product", initial.id, `${initial.sku} · ${initial.name}`);

  try {
    if (initial.status === "publish") {
      const c = completeness(initial);
      if (c.missing.length) {
        throw new MappingError(`Not pushed: published products must be complete. Missing: ${c.missing.join(", ")}`);
      }
    }
    await ensureDependencies(ctx, productId, seen);
    const p = (await loadProduct(ctx.prisma, productId))!;

    const body = toWooProduct(p);
    const res = await upsertProduct(woo, p.wooId, p.sku, body);
    // WooCommerce only upserts the meta it receives: blank pim_* values the PIM no longer has.
    const stale = staleMetaKeys(res.meta_data, body.meta_data);
    if (stale.length) {
      await woo.put(`products/${res.id}`, { meta_data: stale.map((key) => ({ key, value: "" })) });
    }

    // Remember media ids so images are not downloaded again on the next push.
    const images = await ctx.prisma.productImage.findMany({ where: { productId }, orderBy: { position: "asc" } });
    for (const [i, img] of images.entries()) {
      const remoteImg = res.images[i];
      if (remoteImg && img.wooId !== remoteImg.id) {
        await ctx.prisma.productImage.update({ where: { id: img.id }, data: { wooId: remoteImg.id } });
      }
    }
    await ctx.prisma.product.update({ where: { id: productId }, data: { wooId: res.id } });

    if (p.type === "variable") await syncVariations(ctx, woo, productId, res.id);

    await ctx.prisma.product.update({
      where: { id: productId },
      data: { syncStatus: "synced", syncError: null, lastSyncedAt: new Date() },
    });
    return { ok: true, wooId: res.id, error: null };
  } catch (e) {
    const error = errorMessage(e);
    await ctx.prisma.product.update({ where: { id: productId }, data: { syncStatus: "error", syncError: error } });
    return { ok: false, wooId: initial.wooId, error };
  }
}

/** Moves the WooCommerce product to the trash (recoverable). */
export async function deleteProductRemote(ctx: SyncContext, p: { id: string; sku: string; wooId: number | null }) {
  if (p.wooId == null) return;
  await loggedClient(ctx, "product", p.id, p.sku)
    .delete(`products/${p.wooId}`)
    .catch((e) => {
      if (!isNotFound(e) && !(e instanceof WooError && e.code === "woocommerce_rest_already_trashed")) throw e;
    });
}

/** Full push: categories (parents first), attributes, then simple/variable, then grouped products. */
export async function syncAll(ctx: SyncContext) {
  const summary = { categories: 0, attributes: 0, products: 0, failed: [] as string[] };
  const cats = await ctx.prisma.category.findMany({ orderBy: { createdAt: "asc" } });
  for (const c of cats) {
    try {
      await syncCategory(ctx, c.id);
      summary.categories++;
    } catch (e) {
      summary.failed.push(`category ${c.name}: ${errorMessage(e)}`);
    }
  }
  for (const a of await ctx.prisma.attribute.findMany()) {
    try {
      await syncAttribute(ctx, a.id);
      summary.attributes++;
    } catch (e) {
      summary.failed.push(`attribute ${a.name}: ${errorMessage(e)}`);
    }
  }
  const products = await ctx.prisma.product.findMany({ select: { id: true, sku: true, type: true } });
  products.sort((a, b) => Number(a.type === "grouped") - Number(b.type === "grouped"));
  for (const p of products) {
    const r = await syncProduct(ctx, p.id);
    if (r.ok) summary.products++;
    else summary.failed.push(`product ${p.sku}: ${r.error}`);
  }
  return summary;
}
