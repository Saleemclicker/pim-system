import { afterAll, describe, expect, it } from "vitest";
import { productInput } from "@pim/core";
import { createPrisma } from "./client";
import { saveAttribute, saveProduct, setVariations } from "./repo";
import { loadProduct } from "./mapping";

const prisma = createPrisma();
const R = `repo${Date.now().toString(36)}`;
afterAll(() => prisma.$disconnect());

const mk = (sku: string, extra: Record<string, unknown> = {}) =>
  productInput.parse({ type: "simple", name: `${R} ${sku}`, sku: `${R}-${sku}`, regularPrice: "5", ...extra });

describe("saveProduct integrity", () => {
  it("rejects a non-numeric value for a number custom field and rolls back", async () => {
    const key = `${R}_n`.toLowerCase();
    await prisma.customFieldDef.create({ data: { key, label: "Num", type: "number" } });
    await expect(saveProduct(prisma, null, { ...mk("cf1"), customFields: { [key]: "abc" } })).rejects.toThrow(
      /must be a number/,
    );
    expect(await prisma.product.findUnique({ where: { sku: `${R}-cf1` } })).toBeNull();
  });

  it("validates select custom field values against options", async () => {
    const key = `${R}_s`.toLowerCase();
    await prisma.customFieldDef.create({ data: { key, label: "Sel", type: "select", options: JSON.stringify(["A", "B"]) } });
    await expect(saveProduct(prisma, null, { ...mk("cf2"), customFields: { [key]: "C" } })).rejects.toThrow(/one of/);
    const id = await saveProduct(prisma, null, { ...mk("cf3"), customFields: { [key]: "A" } });
    expect(id).toBeTruthy();
  });

  it("refuses to update a variation that belongs to another product", async () => {
    const a = await saveProduct(prisma, null, mk("va", { type: "variable", regularPrice: null }));
    const b = await saveProduct(prisma, null, mk("vb", { type: "variable", regularPrice: null }));
    await setVariations(prisma, b, [{ sku: `${R}-vb-1`, regularPrice: "9", termIds: [] }]);
    const vb = await prisma.variation.findFirstOrThrow({ where: { productId: b } });
    await expect(
      setVariations(prisma, a, [{ id: vb.id, sku: `${R}-hijack`, regularPrice: "1", termIds: [] }]),
    ).rejects.toThrow(/does not belong/);
    const after = await prisma.variation.findUniqueOrThrow({ where: { id: vb.id } });
    expect(after).toMatchObject({ sku: `${R}-vb-1`, regularPrice: "9", productId: b });
  });

  it("rejects attribute terms that belong to a different attribute", async () => {
    const a1 = await prisma.attribute.create({ data: { name: `${R} A1`, slug: `${R}-a1` } });
    const a2 = await prisma.attribute.create({ data: { name: `${R} A2`, slug: `${R}-a2` } });
    const t2 = await prisma.attributeTerm.create({ data: { attributeId: a2.id, name: "X", slug: "x" } });
    await expect(
      saveProduct(prisma, null, { ...mk("at1"), attributes: [{ attributeId: a1.id, termIds: [t2.id] }] }),
    ).rejects.toThrow(/do not belong/);
  });

  it("rejects a grouped product inside a grouped product", async () => {
    const inner = await saveProduct(prisma, null, mk("g-in", { type: "grouped", regularPrice: null }));
    await expect(
      saveProduct(prisma, null, { ...mk("g-out", { type: "grouped", regularPrice: null }), childIds: [inner] }),
    ).rejects.toThrow(/cannot contain grouped/);
  });
});

describe("saveAttribute", () => {
  it("marks products pending when a term they use is removed", async () => {
    const attr = await saveAttribute(prisma, null, {
      name: `${R} Color`,
      slug: `${R}-color`,
      terms: [
        { name: "Red", slug: "red" },
        { name: "Blue", slug: "blue" },
      ],
    });
    const red = attr.terms.find((t) => t.slug === "red")!;
    const blue = attr.terms.find((t) => t.slug === "blue")!;
    const pid = await saveProduct(prisma, null, {
      ...mk("sa1", { type: "variable", regularPrice: null }),
      attributes: [{ attributeId: attr.id, termIds: [red.id, blue.id], visible: true, usedForVariations: true }],
    });
    await setVariations(prisma, pid, [{ sku: `${R}-sa1-blue`, regularPrice: "9", termIds: [blue.id] }]);
    await prisma.product.update({ where: { id: pid }, data: { syncStatus: "synced" } });

    await saveAttribute(prisma, attr.id, { name: `${R} Color`, slug: `${R}-color`, terms: [{ name: "Red", slug: "red" }] });

    expect((await prisma.product.findUniqueOrThrow({ where: { id: pid } })).syncStatus).toBe("pending");
    const p = (await loadProduct(prisma, pid))!;
    expect(p.variations).toHaveLength(1);
    expect(p.variations[0]!.options).toEqual([]);
  });
});
