import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { productInput } from "@pim/core";
import { createPrisma, saveAttribute, saveCategory, saveProduct, setVariations } from "@pim/db";
import { WooClient, wooClientFromEnv } from "./client";
import { deleteProductRemote, syncAttribute, syncCategory, syncProduct, type SyncContext } from "./sync";

const prisma = createPrisma();
const woo = wooClientFromEnv();
const ctx: SyncContext = { prisma, woo };
const P = `it${Date.now().toString(36)}`; // unique prefix per run
const IMG = "https://placehold.co/600x600.png";

const created = { products: [] as number[], categories: [] as number[], attributes: [] as number[] };

interface RemoteProduct {
  id: number;
  sku: string;
  status: string;
  regular_price: string;
  type: string;
  categories: { id: number }[];
  images: { id: number }[];
  attributes: { id: number; options: string[]; variation: boolean }[];
  grouped_products: number[];
  meta_data: { key: string; value: string }[];
}

async function product(over: Record<string, unknown> & { sku: string }, extra: Parameters<typeof saveProduct>[2] extends infer W ? Partial<W> : never = {}) {
  const input = productInput.parse({
    type: "simple",
    name: `Product ${over.sku}`,
    status: "draft",
    description: "Integration test product",
    regularPrice: "10",
    images: [{ url: IMG, alt: "img" }],
    ...over,
  });
  return saveProduct(prisma, null, { ...input, ...extra });
}

async function remember(productId: string) {
  const p = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
  if (p.wooId) created.products.push(p.wooId);
  return p;
}

beforeAll(async () => {
  await prisma.customFieldDef.upsert({ where: { key: "brand" }, create: { key: "brand", label: "Brand" }, update: {} });
});

afterAll(async () => {
  for (const id of created.products) await woo.delete(`products/${id}`, { force: true }).catch(() => {});
  for (const id of created.categories.reverse()) await woo.delete(`products/categories/${id}`, { force: true }).catch(() => {});
  for (const id of created.attributes) await woo.delete(`products/attributes/${id}`, { force: true }).catch(() => {});
  await prisma.$disconnect();
});

describe("categories", () => {
  it("syncs a child category, creating its parent first with the right hierarchy", async () => {
    const parent = await saveCategory(prisma, null, { name: `${P} Clothing`, slug: `${P}-clothing`, description: "", parentId: null });
    const child = await saveCategory(prisma, null, { name: `${P} Tees`, slug: `${P}-tees`, description: "", parentId: parent.id });

    const childWooId = await syncCategory(ctx, child.id);
    const p = await prisma.category.findUniqueOrThrow({ where: { id: parent.id } });
    created.categories.push(p.wooId!, childWooId);

    const remote = await woo.get<{ parent: number; name: string }>(`products/categories/${childWooId}`);
    expect(remote.parent).toBe(p.wooId);
    expect(p.syncStatus).toBe("synced");
  });

  it("adopts an existing WooCommerce category with the same slug instead of failing", async () => {
    const slug = `${P}-existing`;
    const existing = await woo.post<{ id: number }>("products/categories", { name: "Old name", slug });
    created.categories.push(existing.id);
    const c = await saveCategory(prisma, null, { name: `${P} Existing`, slug, description: "", parentId: null });
    expect(await syncCategory(ctx, c.id)).toBe(existing.id);
    expect((await woo.get<{ name: string }>(`products/categories/${existing.id}`)).name).toBe(`${P} Existing`);
  });
});

describe("attributes", () => {
  it("syncs global attribute + terms and removes terms deleted in the PIM", async () => {
    const a = await saveAttribute(prisma, null, {
      name: `${P} Finish`,
      slug: `${P}fin`.slice(0, 28),
      terms: [
        { name: "Matte", slug: "matte" },
        { name: "Gloss", slug: "gloss" },
      ],
    });
    const wooId = await syncAttribute(ctx, a.id);
    created.attributes.push(wooId);
    let terms = await woo.get<{ name: string }[]>(`products/attributes/${wooId}/terms`);
    expect(terms.map((t) => t.name).sort()).toEqual(["Gloss", "Matte"]);

    await saveAttribute(prisma, a.id, { name: a.name, slug: a.slug, terms: [{ name: "Matte", slug: "matte" }] });
    await syncAttribute(ctx, a.id);
    terms = await woo.get<{ name: string }[]>(`products/attributes/${wooId}/terms`);
    expect(terms.map((t) => t.name)).toEqual(["Matte"]);
  });
});

describe("simple products", () => {
  it("creates, then updates in place, with categories, image, custom fields", async () => {
    const cat = await saveCategory(prisma, null, { name: `${P} Kitchen`, slug: `${P}-kitchen`, description: "", parentId: null });
    const id = await product({ sku: `${P}-MUG`, categoryIds: [cat.id] }, { customFields: { brand: "Acme" } });

    const r1 = await syncProduct(ctx, id);
    expect(r1).toMatchObject({ ok: true, error: null });
    const p1 = await remember(id);
    created.categories.push((await prisma.category.findUniqueOrThrow({ where: { id: cat.id } })).wooId!);

    const remote = await woo.get<RemoteProduct>(`products/${r1.wooId}`);
    expect(remote).toMatchObject({ sku: `${P}-MUG`, regular_price: "10.00", status: "draft", type: "simple" });
    expect(remote.categories.map((c) => c.id)).toEqual([created.categories.at(-1)]);
    expect(remote.meta_data).toEqual(expect.arrayContaining([expect.objectContaining({ key: "pim_brand", value: "Acme" })]));
    expect(remote.images).toHaveLength(1);
    const imageId = remote.images[0]!.id;

    // Update price → same WooCommerce product, image not re-uploaded
    const input = productInput.parse({ type: "simple", name: p1.name, sku: p1.sku, description: p1.description, regularPrice: "14.99", images: [{ url: IMG, alt: "img" }], categoryIds: [cat.id] });
    await saveProduct(prisma, id, input);
    const r2 = await syncProduct(ctx, id);
    expect(r2.wooId).toBe(r1.wooId);
    const remote2 = await woo.get<RemoteProduct>(`products/${r1.wooId}`);
    expect(remote2.regular_price).toBe("14.99");
    expect(remote2.images[0]!.id).toBe(imageId);

    const logs = await prisma.syncLog.findMany({ where: { entityId: id } });
    expect(logs.some((l) => l.method === "POST" && l.path === "products" && l.ok)).toBe(true);
    expect(logs.some((l) => l.method === "PUT" && l.ok)).toBe(true);
  });

  it("blanks a custom field in WooCommerce when it is cleared in the PIM", async () => {
    const id = await product({ sku: `${P}-CF` }, { customFields: { brand: "Acme" } });
    const r1 = await syncProduct(ctx, id);
    expect(r1.ok).toBe(true);
    await remember(id);
    const p = await prisma.product.findUniqueOrThrow({ where: { id } });
    const input = productInput.parse({ type: "simple", name: p.name, sku: p.sku, description: p.description, regularPrice: "10", images: [{ url: IMG, alt: "img" }] });
    await saveProduct(prisma, id, { ...input, customFields: { brand: "" } });
    const r2 = await syncProduct(ctx, id);
    expect(r2.ok).toBe(true);
    const remote = await woo.get<RemoteProduct>(`products/${r1.wooId}`);
    const brand = remote.meta_data.find((m) => m.key === "pim_brand");
    expect(brand?.value ?? "").toBe("");
  });

  it("does not create a duplicate when the wooId mapping is lost (SKU fallback)", async () => {
    const id = await product({ sku: `${P}-LOST` });
    const first = await syncProduct(ctx, id);
    created.products.push(first.wooId!);
    await prisma.product.update({ where: { id }, data: { wooId: null } });
    const second = await syncProduct(ctx, id);
    expect(second.wooId).toBe(first.wooId);
  });

  it("refuses to push an incomplete published product", async () => {
    const id = await product({ sku: `${P}-INCOMPLETE`, status: "publish", description: "" });
    const r = await syncProduct(ctx, id);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/Missing: description, category/);
    const p = await prisma.product.findUniqueOrThrow({ where: { id } });
    expect(p).toMatchObject({ syncStatus: "error", wooId: null });
  });

  it("marks the product as error (and logs) when WooCommerce is unreachable", async () => {
    const id = await product({ sku: `${P}-DOWN` });
    const down = new WooClient({ url: "http://127.0.0.1:1", consumerKey: "ck", consumerSecret: "cs", timeoutMs: 2000 });
    const r = await syncProduct({ prisma, woo: down }, id);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/Cannot reach WooCommerce/);
    expect((await prisma.product.findUniqueOrThrow({ where: { id } })).syncStatus).toBe("error");
    expect(await prisma.syncLog.count({ where: { entityId: id, ok: false } })).toBeGreaterThan(0);
  });

  it("delete moves the WooCommerce product to the trash", async () => {
    const id = await product({ sku: `${P}-DEL` });
    const r = await syncProduct(ctx, id);
    created.products.push(r.wooId!);
    await deleteProductRemote(ctx, { id, sku: `${P}-DEL`, wooId: r.wooId });
    expect((await woo.get<RemoteProduct>(`products/${r.wooId}`)).status).toBe("trash");
  });
});

describe("variable products", () => {
  it("pushes generated variations and deletes removed ones", async () => {
    const color = await saveAttribute(prisma, null, {
      name: `${P} Color`,
      slug: `${P}c`,
      terms: [{ name: "Red", slug: "red" }, { name: "Blue", slug: "blue" }],
    });
    const size = await saveAttribute(prisma, null, {
      name: `${P} Size`,
      slug: `${P}s`,
      terms: [{ name: "S", slug: "s" }, { name: "M", slug: "m" }],
    });
    const id = await product(
      { type: "variable", sku: `${P}-TEE`, regularPrice: "" },
      {
        attributes: [
          { attributeId: color.id, termIds: color.terms.map((t) => t.id), usedForVariations: true },
          { attributeId: size.id, termIds: size.terms.map((t) => t.id), usedForVariations: true },
        ],
      },
    );
    const combos = color.terms.flatMap((c) => size.terms.map((s) => [c, s] as const));
    await setVariations(
      prisma,
      id,
      combos.map(([c, s]) => ({ sku: `${P}-TEE-${c.slug}-${s.slug}`, regularPrice: "20.00", termIds: [c.id, s.id] })),
    );

    const r = await syncProduct(ctx, id);
    expect(r.error).toBeNull();
    await remember(id);
    for (const a of [color, size]) created.attributes.push((await prisma.attribute.findUniqueOrThrow({ where: { id: a.id } })).wooId!);

    const parent = await woo.get<RemoteProduct>(`products/${r.wooId}`);
    expect(parent.type).toBe("variable");
    expect(parent.attributes.every((a) => a.variation)).toBe(true);
    let remoteVars = await woo.get<{ sku: string; price: string; attributes: { option: string }[] }[]>(`products/${r.wooId}/variations`);
    expect(remoteVars).toHaveLength(4);
    expect(remoteVars.find((v) => v.sku === `${P}-TEE-red-m`)?.attributes.map((a) => a.option).sort()).toEqual(["M", "Red"]);
    expect(await prisma.variation.count({ where: { productId: id, wooId: null } })).toBe(0);

    // Remove one variation in the PIM → it disappears from WooCommerce
    const vars = await prisma.variation.findMany({ where: { productId: id }, include: { options: true }, orderBy: { position: "asc" } });
    await setVariations(
      prisma,
      id,
      vars.slice(1).map((v) => ({ id: v.id, sku: v.sku, regularPrice: v.regularPrice, termIds: v.options.map((o) => o.termId) })),
    );
    await syncProduct(ctx, id);
    remoteVars = await woo.get(`products/${r.wooId}/variations`);
    expect(remoteVars).toHaveLength(3);
  });
});

describe("grouped products", () => {
  it("syncs unsynced children first and links them", async () => {
    const a = await product({ sku: `${P}-GA` });
    const b = await product({ sku: `${P}-GB` });
    const g = await product({ type: "grouped", sku: `${P}-GIFT`, regularPrice: "" }, { childIds: [a, b] });

    const r = await syncProduct(ctx, g);
    expect(r.error).toBeNull();
    const [pa, pb] = [await remember(a), await remember(b)];
    await remember(g);
    const remote = await woo.get<RemoteProduct>(`products/${r.wooId}`);
    expect(remote.type).toBe("grouped");
    expect(remote.grouped_products.sort()).toEqual([pa.wooId, pb.wooId].sort());
  });
});
