"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { customFieldDefInput } from "@pim/core";
import { syncProduct } from "@pim/woo";
import { errorText, prisma, syncContext } from "@/lib/server";

function back(params: Record<string, string>): never {
  redirect(`/custom-fields?${new URLSearchParams(params)}`);
}

export async function saveFieldAction(form: FormData) {
  const parsed = customFieldDefInput.safeParse({
    key: form.get("key"),
    label: form.get("label"),
    type: form.get("type"),
    options: String(form.get("options") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  });
  if (!parsed.success) back({ error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
  try {
    const position = await prisma.customFieldDef.count();
    await prisma.customFieldDef.create({ data: { ...parsed.data, options: JSON.stringify(parsed.data.options), position } });
  } catch (e) {
    back({ error: errorText(e) });
  }
  revalidatePath("/custom-fields");
  back({ msg: `Added field “${parsed.data.label}”` });
}

export async function deleteFieldAction(form: FormData) {
  const id = String(form.get("id"));
  const affected = await prisma.customFieldValue.findMany({ where: { fieldId: id }, select: { productId: true } });
  await prisma.customFieldDef.delete({ where: { id } });
  // Push affected products so the pim_<key> meta is blanked in WooCommerce (PIM is the source of truth).
  const ctx = syncContext();
  let failed = 0;
  for (const { productId } of affected) if (!(await syncProduct(ctx, productId)).ok) failed++;
  revalidatePath("/custom-fields");
  back({
    msg:
      `Field deleted (its values were removed from ${affected.length} product(s)).` +
      (failed ? ` ${failed} could not be updated in WooCommerce — see Sync log.` : ""),
  });
}
