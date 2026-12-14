"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attributeInput, parseTermLines } from "@pim/core";
import { saveAttribute, TermsInUseError } from "@pim/db";
import { pushAttributeChange, removeAttribute, syncAttribute } from "@pim/woo";
import { errorText, prisma, syncContext } from "@/lib/server";

function back(params: Record<string, string>): never {
  redirect(`/attributes?${new URLSearchParams(params)}`);
}

export async function saveAttributeAction(form: FormData) {
  const id = (form.get("id") as string) || null;
  const parsed = attributeInput.safeParse({ name: form.get("name"), slug: form.get("slug") || undefined });
  if (!parsed.success) back({ error: parsed.error.issues.map((i) => i.message).join("; ") });

  // One term per line. "Old name => New name" renames an existing term in place (keeps its products).
  const { terms, problems } = parseTermLines(String(form.get("terms") ?? ""));
  if (problems.length) back({ error: `Nothing saved. ${problems.join("; ")}` });

  let saved;
  try {
    saved = await saveAttribute(prisma, id, { ...parsed.data, terms }, { removeInUse: form.get("removeInUse") === "on" });
  } catch (e) {
    back({ error: e instanceof TermsInUseError ? `Nothing saved. ${e.message}` : errorText(e) });
  }  await pushAttributeChange(syncContext(), saved.id);
  revalidatePath("/attributes");
  back({ msg: `Saved “${saved.name}” with ${terms.length} terms` });
}

export async function deleteAttributeAction(form: FormData) {
  const id = String(form.get("id"));
  const attr = await prisma.attribute.findUnique({ where: { id } });
  if (!attr) back({});
  const res = await removeAttribute(syncContext(), id);
  if (!res.ok) back({ error: res.error });
  revalidatePath("/attributes");
  back({ msg: `Deleted "${attr.name}"` });
}
export async function retryAttributeAction(form: FormData) {
  await syncAttribute(syncContext(), String(form.get("id"))).catch(() => {});
  back({});
}
