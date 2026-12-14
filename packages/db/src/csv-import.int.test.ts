import { afterAll, describe, expect, it } from "vitest";
import { parseCsv } from "@pim/core";
import { createPrisma } from "./client";
import { importCsvRows } from "./csv-import";
import { loadProduct } from "./mapping";

const prisma = createPrisma();
const R = `csv${Date.now().toString(36)}`;
afterAll(() => prisma.$disconnect());

const csv = (s: string) => {
  const { rows, errors } = parseCsv(s);
  expect(errors).toEqual([]);
  return rows;
};

describe("importCsvRows", () => {
  it("creates products, category paths, attributes, terms, variations and grouped links", async () => {
    await prisma.customFieldDef.upsert({ where: { key: "brand" }, create: { key: "brand", label: "Brand" }, update: {} });
    const res = await importCsvRows(
      prisma,
      csv(
        [
          "type,sku,parent_sku,name,status,regular_price,categories,images,attributes,children,meta:brand",
          `simple,${R}-A,,Alpha,draft,5,${R} Home > ${R} Decor,https://x.io/a.png,,,Acme`,
          `variable,${R}-V,,Vee,draft,,${R} Home,,${R}Col*=Red|Blue,,`,
          `variation,${R}-V-R,${R}-V,,,11,,,${R}Col=Red,,`,
          `variation,${R}-V-B,${R}-V,,,12,,,${R}Col=Blue,,`,
          `grouped,${R}-G,,Gee,draft,,,,,${R}-A | ${R}-V,`,
        ].join("\n"),
      ),
    );
    expect(res.errors).toEqual([]);
    expect(res).toMatchObject({ created: 3, updated: 0 });

    const a = (await loadProduct(prisma, (await prisma.product.findUniqueOrThrow({ where: { sku: `${R}-A` } })).id))!;
    expect(a).toMatchObject({ name: "Alpha", regularPrice: "5.00" });
    expect(a.images.map((i) => i.url)).toEqual(["https://x.io/a.png"]);
    expect(a.customFields).toEqual([{ key: "brand", value: "Acme" }]);
    const decor = await prisma.category.findFirstOrThrow({ where: { name: `${R} Decor` }, include: { parent: true } });
    expect(decor.parent?.name).toBe(`${R} Home`);
    expect(a.categories.map((c) => c.id)).toEqual([decor.id]);

    const v = (await loadProduct(prisma, (await prisma.product.findUniqueOrThrow({ where: { sku: `${R}-V` } })).id))!;
    expect(v.attributes[0]).toMatchObject({ usedForVariations: true });
    expect(v.attributes[0]!.terms.map((t) => t.name)).toEqual(["Red", "Blue"]);
    expect(v.variations.map((x) => [x.sku, x.regularPrice, x.options[0]!.term.name])).toEqual([
      [`${R}-V-R`, "11.00", "Red"],
      [`${R}-V-B`, "12.00", "Blue"],
    ]);

    const g = (await loadProduct(prisma, (await prisma.product.findUniqueOrThrow({ where: { sku: `${R}-G` } })).id))!;
    expect(g.children.map((c) => c.sku)).toEqual([`${R}-A`, `${R}-V`]);
  });

  it("updates only the columns present and keeps everything else", async () => {
    const res = await importCsvRows(prisma, csv(`sku,regular_price\n${R}-A,6.5\n`));
    expect(res).toMatchObject({ created: 0, updated: 1, errors: [] });
    const a = (await loadProduct(prisma, (await prisma.product.findUniqueOrThrow({ where: { sku: `${R}-A` } })).id))!;
    expect(a).toMatchObject({ name: "Alpha", regularPrice: "6.50" });
    expect(a.images).toHaveLength(1);
    expect(a.customFields).toEqual([{ key: "brand", value: "Acme" }]);
    expect((await prisma.product.findUniqueOrThrow({ where: { sku: `${R}-A` } })).syncStatus).toBe("pending");
  });

  it("reports per-row errors without aborting the rest", async () => {
    const res = await importCsvRows(
      prisma,
      csv(`type,sku,parent_sku,name,regular_price\nsimple,${R}-BAD,,Bad,abc\nsimple,${R}-OK,,Ok,1\nvariation,${R}-X,${R}-NOPE,,1\n`),
    );
    expect(res.created).toBe(1);
    expect(res.errors.map((e) => e.sku)).toEqual([`${R}-BAD`, `${R}-X`]);
    expect(res.errors[1]!.message).toMatch(/parent/i);
  });

  it("de-duplicates repeated grouped children instead of failing", async () => {
    const res = await importCsvRows(
      prisma,
      csv(`type,sku,name,status,children\nsimple,${R}-D1,D1,draft,\ngrouped,${R}-DG,DG,draft,${R}-D1 | ${R}-D1\n`),
    );
    expect(res.errors).toEqual([]);
    const g = (await loadProduct(prisma, (await prisma.product.findUniqueOrThrow({ where: { sku: `${R}-DG` } })).id))!;
    expect(g.children.map((c) => c.sku)).toEqual([`${R}-D1`]);
  });

  it("rejects a grouped product nested inside another grouped product, keeping the old links", async () => {
    const res = await importCsvRows(
      prisma,
      csv(`type,sku,name,status,children\ngrouped,${R}-OUT,Out,draft,${R}-DG\n`),
    );
    expect(res.errors.map((e) => e.message).join(" ")).toMatch(/cannot contain grouped/i);
    const out = await prisma.product.findUniqueOrThrow({ where: { sku: `${R}-OUT` } });
    expect(await prisma.groupedChild.count({ where: { parentId: out.id } })).toBe(0);
  });

  it("leaves no orphan category or attribute when the row itself is invalid", async () => {
    const res = await importCsvRows(
      prisma,
      csv(`type,sku,name,regular_price,categories,attributes\nsimple,${R}-ORPH,Orph,abc,${R} Ghost Cat,${R}GhostAttr=Red\n`),
    );
    expect(res.errors).toHaveLength(1);
    expect(await prisma.category.count({ where: { name: `${R} Ghost Cat` } })).toBe(0);
    expect(await prisma.attribute.count({ where: { name: `${R}GhostAttr` } })).toBe(0);
  });

  it("keeps non-Latin terms and categories distinct (no empty slugs)", async () => {
    const res = await importCsvRows(
      prisma,
      csv(`type,sku,name,status,categories,attributes\nsimple,${R}-ZH,Zh,draft,${R}类 > 红,${R}Co*=红色|蓝色\n`),
    );
    expect(res.errors).toEqual([]);
    const attr = await prisma.attribute.findFirstOrThrow({ where: { name: `${R}Co` }, include: { terms: true } });
    expect(attr.terms.map((t) => t.name).sort()).toEqual(["红色", "蓝色"].sort());
    expect(new Set(attr.terms.map((t) => t.slug)).size).toBe(2);
    expect(attr.terms.every((t) => t.slug !== "")).toBe(true);
  });

  it("rejects a non-integer stock_quantity on a variation row", async () => {
    const res = await importCsvRows(
      prisma,
      csv(
        [
          "type,sku,parent_sku,name,status,attributes,regular_price,stock_quantity",
          `variable,${R}-SV,,SV,draft,${R}Sz*=S,,`,
          `variation,${R}-SV-S,${R}-SV,,,${R}Sz=S,5,abc`,
        ].join("\n"),
      ),
    );
    expect(res.errors.map((e) => e.message).join(" ")).toMatch(/whole number/);
  });
});
