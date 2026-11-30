import { afterAll, describe, expect, it } from "vitest";
import { productInput } from "@pim/core";
import { createPrisma, saveAttribute, saveCategory, saveProduct } from "@pim/db";
import { wooClientFromEnv, WooClient } from "./client";
import { pushProductChange, removeAttribute, removeCategory, removeProduct } from "./catalog-changes";
import { syncProduct, type SyncContext } from "./sync";

const prisma = createPrisma();
const woo = wooClientFromEnv();
const ctx: SyncContext = { prisma, woo };
const P = `cc${Date.now().toString(36)}`;
const IMG = "https://placehold.co/600x600.png";
const remote = { products: [] as number[], categories: [] as number[], attributes: [] as number[] };

afterAll(async () => {
  for (const id of remote.products) await woo.delete(`products/${id}`, { force: true }).catch(() => {});
  for (const id of remote.categories) await woo.delete(`products/categories/${id}`, { force: true }).catch(() => {});
  for (const id of remote.attributes) await woo.delete(`products/attributes/${id}`, { force: true }).catch(() => {});
  await prisma.$disconnect();
});

async function mkProduct(sku: string, over: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  const input = productInput.parse({
    type: "simple", name: `Product ${sku}`, status: "draft", description: "d", regularPrice: "10",
    images: [{ url: IMG, alt: "i" }], ...over, sku,
  });
  const id = await saveProduct(prisma, null, { ...input, ...extra });
  return id;
}

async function pushed(id: string) {
  const r = await syncProduct(ctx, id);
  expect(r.ok).toBe(true);
  const row = await prisma.product.findUniqueOrThrow({ where: { id } });
  remote.products.push(row.wooId!);
  return row;
}

describe("pushProductChange", () => {
  it("pushes the product and flags grouped products that include it", async () => {
    const child = await mkProduct(`${P}-C1`);
    const group = await mkProduct(`${P}-G1`, { type: "grouped" }, { childIds: [child] });
    await pushed(child);
    await pushed(group);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: group } })).syncStatus).toBe("synced");

    await prisma.product.update({ where: { id: child }, data: { name: "Renamed child" } });
    const res = await pushProductChange(ctx, child);
    expect(res.ok).toBe(true);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: group } })).syncStatus).toBe("pending");
  });
});

describe("removeProduct", () => {
  it("trashes it remotely, deletes it locally and re-pushes the grouped products that listed it", async () => {
    const child = await mkProduct(`${P}-C2`);
    const group = await mkProduct(`${P}-G2`, { type: "grouped" }, { childIds: [child] });
    const childRow = await pushed(child);
    await pushed(group);

    const res = await removeProduct(ctx, child);
    expect(res).toEqual({ ok: true });
    expect(await prisma.product.findUnique({ where: { id: child } })).toBeNull();
    const remoteChild = await woo.get<{ status: string }>(`products/${childRow.wooId}`);
    expect(remoteChild.status).toBe("trash");
    const g = await prisma.product.findUniqueOrThrow({ where: { id: group } });
    expect(g.syncStatus).toBe("synced");
    const remoteGroup = await woo.get<{ grouped_products: number[] }>(`products/${g.wooId}`);
    expect(remoteGroup.grouped_products).not.toContain(childRow.wooId);
  });

  it("keeps the local product when WooCommerce cannot be reached", async () => {
    const id = await mkProduct(`${P}-C3`);
    await pushed(id);
    const down = new WooClient({ url: "http://127.0.0.1:1", consumerKey: "ck", consumerSecret: "cs", timeoutMs: 2000 });
    const res = await removeProduct({ prisma, woo: down }, id);
    expect(res.ok).toBe(false);
    expect(await prisma.product.findUnique({ where: { id } })).not.toBeNull();
  });
});

describe("removeCategory", () => {
  it("moves children up to the deleted category's parent and re-pushes them", async () => {
    const top = await saveCategory(prisma, null, { name: `${P} Top`, slug: `${P}-top`, description: "", parentId: null });
    const mid = await saveCategory(prisma, null, { name: `${P} Mid`, slug: `${P}-mid`, description: "", parentId: top.id });
    const leaf = await saveCategory(prisma, null, { name: `${P} Leaf`, slug: `${P}-leaf`, description: "", parentId: mid.id });
    const { syncCategory } = await import("./sync");
    await syncCategory(ctx, leaf.id);
    const rows = await prisma.category.findMany({ where: { id: { in: [top.id, mid.id, leaf.id] } } });
    for (const r of rows) remote.categories.push(r.wooId!);

    expect(await removeCategory(ctx, mid.id)).toEqual({ ok: true });
    const l = await prisma.category.findUniqueOrThrow({ where: { id: leaf.id } });
    expect(l.parentId).toBe(top.id);
    expect(l.syncStatus).toBe("synced");
    const topRow = rows.find((r) => r.id === top.id)!;
    const remoteLeaf = await woo.get<{ parent: number }>(`products/categories/${l.wooId}`);
    expect(remoteLeaf.parent).toBe(topRow.wooId);
  });
});

describe("removeAttribute", () => {
  it("refuses while a product uses it, and deletes it once free", async () => {
    const attr = await saveAttribute(prisma, null, { name: `${P} Fit`, slug: `${P}fit`, terms: [{ name: "Slim", slug: "slim" }] });
    const slim = attr.terms[0]!;
    const pid = await mkProduct(`${P}-A1`, {}, { attributes: [{ attributeId: attr.id, termIds: [slim.id], visible: true, usedForVariations: false }] });

    const blocked = await removeAttribute(ctx, attr.id);
    expect(blocked.ok).toBe(false);
    expect(await prisma.attribute.findUnique({ where: { id: attr.id } })).not.toBeNull();

    await prisma.productAttribute.deleteMany({ where: { productId: pid } });
    expect(await removeAttribute(ctx, attr.id)).toEqual({ ok: true });
    expect(await prisma.attribute.findUnique({ where: { id: attr.id } })).toBeNull();
  });
});
