"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseCsv } from "@pim/core";
import { importCsvRows } from "@pim/db";
import { syncProduct } from "@pim/woo";
import { MAX_CSV_BYTES } from "@/lib/limits";
import { prisma, syncContext } from "@/lib/server";

export async function importCsvAction(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) redirect(`/import-export?error=${encodeURIComponent("Choose a CSV file first.")}`);
  if (file.size > MAX_CSV_BYTES) redirect(`/import-export?error=${encodeURIComponent("CSV is larger than 5 MB.")}`);

  const { rows, errors: parseErrors } = parseCsv(await file.text());
  const res = await importCsvRows(prisma, rows);

  // Push what changed (auto-sync, same as saving in the UI).
  const ctx = syncContext();
  let pushed = 0;
  for (const id of res.productIds) if ((await syncProduct(ctx, id)).ok) pushed++;

  const problems = [
    ...parseErrors.map((e) => `line ${e.line}: ${e.message}`),
    ...res.errors.map((e) => `${e.sku}: ${e.message}`),
  ];
  const msg =
    `Import finished: ${res.created} created, ${res.updated} updated, ${problems.length} errors. ` +
    `Synced ${pushed}/${res.productIds.length} to WooCommerce.`;
  revalidatePath("/", "layout");
  const params = new URLSearchParams({ msg });
  if (problems.length) params.set("error", problems.slice(0, 8).join(" · "));
  redirect(`/import-export?${params}`);
}
