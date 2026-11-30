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
});
