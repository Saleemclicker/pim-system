"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { generateVariations, productInput, productRelationsInput, variationInput, variationRowRefs } from "@pim/core";
import { loadProduct, saveProduct, setVariations, type VariationWrite } from "@pim/db";
import { deleteProductRemote, syncProduct } from "@pim/woo";
import { errorText, prisma, syncContext } from "@/lib/server";

export interface FormState {
  errors: Record<string, string>;
  message: string | null;
}

export interface ProductFormPayload {
  id: string | null;
  type: string;
  name: string;
  slug: string;
  sku: string;
  status: string;
  description: string;
  shortDescription: string;
  regularPrice: string;
  salePrice: string;
  manageStock: boolean;
  stockQuantity: string;
  stockStatus: string;
  weight: string;
  length: string;
  width: string;
  height: string;
  images: { url: string; alt: string }[];
  categoryIds: string[];
  attributes: { attributeId: string; termIds: string[]; visible: boolean; usedForVariations: boolean }[];
  childIds: string[];
  customFields: Record<string, string>;
}

function issuesToErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const errors: Record<string, string> = {};
  for (const i of issues) errors[String(i.path[0] ?? "form")] ??= i.message;
  return errors;
}

function readJson(form: FormData): unknown {
  try { return JSON.parse(String(form.get("payload") ?? "")); } catch { return null; }
}

const UNREADABLE = "The form could not be read. Reload the page and try again.";

export async function saveProductAction(_prev: FormState, form: FormData): Promise<FormState> {
  const payload = readJson(form) as ProductFormPayload | null;
  if (!payload || typeof payload !== "object") return { errors: {}, message: UNREADABLE };
  const parsed = productInput.safeParse(payload);
  if (!parsed.success) return { errors: issuesToErrors(parsed.error.issues), message: "Please fix the highlighted fields." };
  const rel = productRelationsInput.safeParse(payload);
  if (!rel.success) return { errors: issuesToErrors(rel.error.issues), message: "Please fix the highlighted fields." };

  let id: string;
  try {
    id = await saveProduct(prisma, typeof payload.id === "string" && payload.id ? payload.id : null, {
      ...parsed.data,
      attributes: rel.data.attributes.filter((a) => a.termIds.length > 0),
      childIds: parsed.data.type === "grouped" ? rel.data.childIds : [],
      customFields: rel.data.customFields,
    });
  } catch (e) {
    const msg = errorText(e);
    return { errors: msg.includes("sku") ? { sku: "This SKU is already used by another product" } : {}, message: msg };
  }
  // Auto-sync on save. The save is already committed; a failed push is shown on the product page.
  await syncProduct(syncContext(), id);
  await markParentsPending(id);
  revalidatePath("/products");
  redirect(`/products/${id}`);
}

/** Grouped products that link to this product should be re-pushed when it changes identity/removal. */
async function markParentsPending(childId: string) {
  const parents = await prisma.groupedChild.findMany({ where: { childId }, select: { parentId: true } });
  if (parents.length) {
    await prisma.product.updateMany({
      where: { id: { in: parents.map((p) => p.parentId) }, syncStatus: "synced" },
      data: { syncStatus: "pending" },
    });
  }
}

export async function retrySyncAction(form: FormData) {
  const id = String(form.get("id"));
  await syncProduct(syncContext(), id);
  revalidatePath(`/products/${id}`);
  redirect(String(form.get("back") || `/products/${id}`));
}

export async function bulkSyncAction(form: FormData) {
  const ids = form.getAll("ids").map(String);
  const ctx = syncContext();
  let ok = 0;
  for (const id of ids) if ((await syncProduct(ctx, id)).ok) ok++;
  revalidatePath("/products");
  redirect(`/products?msg=${encodeURIComponent(`Synced ${ok} of ${ids.length} products`)}`);
}

export async function deleteProductAction(form: FormData) {
  const id = String(form.get("id"));
  const p = await prisma.product.findUnique({ where: { id } });
  if (!p) redirect("/products");
  try {
    await deleteProductRemote(syncContext(), p);
  } catch (e) {
    redirect(`/products/${id}?error=${encodeURIComponent(`Could not delete in WooCommerce: ${errorText(e)}`)}`);
  }
  const parents = await prisma.groupedChild.findMany({ where: { childId: id }, select: { parentId: true } });
  await prisma.product.delete({ where: { id } });
  const ctx = syncContext();
  for (const { parentId } of parents) await syncProduct(ctx, parentId);
  revalidatePath("/products");
  redirect("/products");
}

export async function generateVariationsAction(form: FormData) {
  const id = String(form.get("id"));
  const p = await loadProduct(prisma, id);
  if (!p) redirect("/products");
  const selections = p.attributes.filter((a) => a.usedForVariations && a.terms.length > 0);
  if (selections.length === 0) {
    redirect(`/products/${id}?error=${encodeURIComponent("Tick “Used for variations” on at least one attribute and save first.")}`);
  }
  const drafts = generateVariations({ baseSku: p.sku, basePrice: null, selections, existing: p.variations });
  const current = new Map(p.variations.map((v) => [v.id, v]));
  const writes: VariationWrite[] = drafts.map((d) => {
    const v = d.id ? current.get(d.id) : undefined;
    return v
      ? { id: v.id, sku: v.sku, regularPrice: v.regularPrice, salePrice: v.salePrice, manageStock: v.manageStock, stockQuantity: v.stockQuantity, stockStatus: v.stockStatus, imageUrl: v.imageUrl, termIds: d.options.map((o) => o.term.id) }
      : { id: null, sku: d.sku, regularPrice: d.regularPrice, termIds: d.options.map((o) => o.term.id) };
  });
  try {
    await setVariations(prisma, id, writes);
  } catch (e) {
    redirect(`/products/${id}?error=${encodeURIComponent(errorText(e))}`);
  }
  await syncProduct(syncContext(), id);
  const added = drafts.filter((d) => d.isNew).length;
  redirect(`/products/${id}?msg=${encodeURIComponent(`Generated ${added} new variation(s). Fill in their prices and save.`)}#variations`);
}

export interface VariationRowPayload {
  id: string | null;
  sku: string;
  regularPrice: string;
  salePrice: string;
  manageStock: boolean;
  stockQuantity: string;
  stockStatus: string;
  imageUrl: string;
  termIds: string[];
  remove: boolean;
}

export async function saveVariationsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get("productId"));
  const rawRows = readJson(form);
  if (!Array.isArray(rawRows)) return { errors: {}, message: UNREADABLE };
  const rows = rawRows as VariationRowPayload[];
  const errors: Record<string, string> = {};
  const writes: VariationWrite[] = [];
  const skus = new Set<string>();
  rows.forEach((r, i) => {
    if (r.remove) return;
    const parsed = variationInput.safeParse(r);
    if (!parsed.success) {
      errors[`row${i}`] = parsed.error.issues.map((x) => `${String(x.path[0])}: ${x.message}`).join("; ");
      return;
    }
    const refs = variationRowRefs.safeParse(r);
    if (!refs.success) {
      errors[`row${i}`] = refs.error.issues.map((x) => `${String(x.path[0])}: ${x.message}`).join("; ");
      return;
    }
    if (skus.has(parsed.data.sku)) errors[`row${i}`] = `Duplicate SKU ${parsed.data.sku}`;
    skus.add(parsed.data.sku);
    writes.push({ id: refs.data.id, ...parsed.data, termIds: refs.data.termIds });
  });
  if (Object.keys(errors).length) return { errors, message: "Some variations are invalid." };
  try {
    await setVariations(prisma, id, writes);
  } catch (e) {
    return { errors: {}, message: errorText(e) };
  }
  await syncProduct(syncContext(), id);
  revalidatePath(`/products/${id}`);
  redirect(`/products/${id}#variations`);
}
