import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrisma, loadProduct } from "@pim/db";
import { wooClientFromEnv } from "./client";
import { importFromWoo } from "./import";
import type { SyncContext } from "./sync";

const prisma = createPrisma();
const woo = wooClientFromEnv();
const ctx: SyncContext = { prisma, woo };
const P = `imp${Date.now().toString(36)}`;
const IMG = "https://placehold.co/400x400.png";
const ids = { products: [] as number[], categories: [] as number[], attributes: [] as number[] };

let simpleId = 0;
let variableId = 0;
let groupedId = 0;

beforeAll(async () => {
  // Build a small catalog directly in WooCommerce (as if it pre-existed the PIM).
  const parent = await woo.post<{ id: number }>("products/categories", { name: `${P} Home`, slug: `${P}-home` });
  const child = await woo.post<{ id: number }>("products/categories", { name: `${P} Decor`, slug: `${P}-decor`, parent: parent.id });
  ids.categories.push(child.id, parent.id);

  const attr = await woo.post<{ id: number }>("products/attributes", { name: `${P} Shade`, slug: `${P}sh` });
  ids.attributes.push(attr.id);
  await woo.post(`products/attributes/${attr.id}/terms`, { name: "Light" });
  await woo.post(`products/attributes/${attr.id}/terms`, { name: "Dark" });

  const simple = await woo.post<{ id: number }>("products", {
    name: `${P} Vase`, type: "simple", sku: `${P}-VASE`, regular_price: "30", sale_price: "25",
    description: "Glass vase", categories: [{ id: child.id }], images: [{ src: IMG }],
    weight: "1.2", dimensions: { length: "10", width: "10", height: "30" },
    manage_stock: true, stock_quantity: 7,
    meta_data: [{ key: "pim_material", value: "Glass" }],
  });
  simpleId = simple.id;

  const variable = await woo.post<{ id: number }>("products", {
    name: `${P} Lamp`, type: "variable", sku: `${P}-LAMP`, categories: [{ id: parent.id }],
    attributes: [{ id: attr.id, options: ["Light", "Dark"], variation: true, visible: true }],
  });
  variableId = variable.id;
  await woo.post(`products/${variable.id}/variations/batch`, {
    create: [
      { sku: `${P}-LAMP-L`, regular_price: "40", attributes: [{ id: attr.id, option: "Light" }] },
      { sku: `${P}-LAMP-D`, regular_price: "45", attributes: [{ id: attr.id, option: "Dark" }] },
    ],
  });

  const grouped = await woo.post<{ id: number }>("products", {
    name: `${P} Set`, type: "grouped", sku: `${P}-SET`, grouped_products: [simple.id, variable.id],
  });
  groupedId = grouped.id;
  ids.products.push(grouped.id, variable.id, simple.id);
});

afterAll(async () => {
  for (const id of ids.products) await woo.delete(`products/${id}`, { force: true }).catch(() => {});
  for (const id of ids.categories) await woo.delete(`products/categories/${id}`, { force: true }).catch(() => {});
  for (const id of ids.attributes) await woo.delete(`products/attributes/${id}`, { force: true }).catch(() => {});
  await prisma.$disconnect();
});

describe("importFromWoo", () => {
  it("imports categories (with hierarchy), attributes, terms and all product types", async () => {
    const summary = await importFromWoo(ctx);
    expect(summary.products).toBeGreaterThanOrEqual(3);

    const decor = await prisma.category.findUniqueOrThrow({ where: { slug: `${P}-decor` }, include: { parent: true } });
    expect(decor.parent?.slug).toBe(`${P}-home`);
    expect(decor.syncStatus).toBe("synced");

    const shade = await prisma.attribute.findUniqueOrThrow({ where: { slug: `${P}sh` }, include: { terms: true } });
    expect(shade.terms.map((t) => t.name).sort()).toEqual(["Dark", "Light"]);

    const vaseRow = await prisma.product.findUniqueOrThrow({ where: { sku: `${P}-VASE` } });
    const vase = (await loadProduct(prisma, vaseRow.id))!;
    expect(vase).toMatchObject({
      type: "simple", regularPrice: "30.00", salePrice: "25.00", wooId: simpleId,
      manageStock: true, stockQuantity: 7, weight: "1.2", height: "30",
    });
    expect(vase.categories.map((c) => c.name)).toEqual([`${P} Decor`]);
    expect(vase.images).toHaveLength(1);
    expect(vase.images[0]!.wooId).toBeTypeOf("number");
    expect(vase.customFields).toEqual([{ key: "material", value: "Glass" }]);
    expect(vaseRow.syncStatus).toBe("synced");

    const lampRow = await prisma.product.findUniqueOrThrow({ where: { sku: `${P}-LAMP` } });
    const lamp = (await loadProduct(prisma, lampRow.id))!;
    expect(lamp.type).toBe("variable");
    expect(lamp.attributes[0]).toMatchObject({ usedForVariations: true });
    expect(lamp.variations.map((v) => [v.sku, v.regularPrice, v.options[0]!.term.name]).sort()).toEqual([
      [`${P}-LAMP-D`, "45.00", "Dark"],
      [`${P}-LAMP-L`, "40.00", "Light"],
    ]);

    const setRow = await prisma.product.findUniqueOrThrow({ where: { sku: `${P}-SET` } });
    const set = (await loadProduct(prisma, setRow.id))!;
    expect(set.children.map((c) => c.wooId).sort()).toEqual([simpleId, variableId].sort());
    expect(set.wooId).toBe(groupedId);
  });

  it("is idempotent: a second import creates no duplicates", async () => {
    const before = {
      products: await prisma.product.count(),
      variations: await prisma.variation.count(),
      categories: await prisma.category.count(),
      terms: await prisma.attributeTerm.count(),
    };
    await importFromWoo(ctx);
    expect({
      products: await prisma.product.count(),
      variations: await prisma.variation.count(),
      categories: await prisma.category.count(),
      terms: await prisma.attributeTerm.count(),
    }).toEqual(before);
  });
});
