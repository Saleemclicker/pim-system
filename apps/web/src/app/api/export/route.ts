import { productsToCsvRows, toCsv } from "@pim/core";
import { productInclude, toDomainProduct } from "@pim/db";
import { categoryTree, prisma } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const [rows, tree, fields] = await Promise.all([
    prisma.product.findMany({ include: productInclude, orderBy: [{ type: "asc" }, { sku: "asc" }] }),
    categoryTree(),
    prisma.customFieldDef.findMany({ orderBy: { position: "asc" } }),
  ]);
  const paths = new Map(tree.map((c) => [c.id, c.path]));
  // grouped products last so their children appear first when re-imported
  const products = rows.map(toDomainProduct).sort((a, b) => Number(a.type === "grouped") - Number(b.type === "grouped"));
  const csv = toCsv(productsToCsvRows(products, (id) => paths.get(id) ?? id), fields.map((f) => f.key));
  const date = new Date().toISOString().slice(0, 10);
  return new Response("﻿" + csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="pim-catalog-${date}.csv"`,
    },
  });
}
