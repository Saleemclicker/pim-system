"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attributeInput, termInput } from "@pim/core";
import { saveAttribute } from "@pim/db";
import { deleteAttributeRemote, syncAttribute } from "@pim/woo";
import { errorText, prisma, syncContext } from "@/lib/server";

function back(params: Record<string, string>): never {
  redirect(`/attributes?${new URLSearchParams(params)}`);
}

export async function saveAttributeAction(form: FormData) {
  const id = (form.get("id") as string) || null;
  const parsed = attributeInput.safeParse({ name: form.get("name"), slug: form.get("slug") || undefined });
  if (!parsed.success) back({ error: parsed.error.issues.map((i) => i.message).join("; ") });

  const lines = String(form.get("terms") ?? "")
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);
  const terms: { name: string; slug: string }[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const t = termInput.safeParse({ name: line });
    if (!t.success || seen.has(t.data.slug)) continue;
    seen.add(t.data.slug);
    terms.push(t.data);
  }

  let saved;
  try {
    saved = await saveAttribute(prisma, id, { ...parsed.data, terms });
  } catch (e) {
    back({ error: errorText(e) });
  }
  await syncAttribute(syncContext(), saved.id).catch(() => {});
  revalidatePath("/attributes");
  back({ msg: `Saved “${saved.name}” with ${terms.length} terms` });
}

export async function deleteAttributeAction(form: FormData) {
  const id = String(form.get("id"));
  const attr = await prisma.attribute.findUnique({ where: { id } });
  if (!attr) back({});
  const used = await prisma.productAttribute.count({ where: { attributeId: id } });
  if (used > 0) back({ error: `“${attr.name}” is used by ${used} product(s). Remove it from them first.` });
  try {
    await deleteAttributeRemote(syncContext(), attr);
  } catch (e) {
    back({ error: `WooCommerce: ${errorText(e)}` });
  }
  await prisma.attribute.delete({ where: { id } });
  revalidatePath("/attributes");
  back({ msg: `Deleted “${attr.name}”` });
}

export async function retryAttributeAction(form: FormData) {
  await syncAttribute(syncContext(), String(form.get("id"))).catch(() => {});
  back({});
}
