"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { categoryInput } from "@pim/core";
import { saveCategory } from "@pim/db";
import { pushCategoryChange, removeCategory, syncCategory } from "@pim/woo";
import { errorText, prisma, syncContext } from "@/lib/server";

function back(params: Record<string, string>): never {
  redirect(`/categories?${new URLSearchParams(params)}`);
}

export async function saveCategoryAction(form: FormData) {
  const id = (form.get("id") as string) || null;
  const parsed = categoryInput.safeParse({
    name: form.get("name"),
    slug: form.get("slug") || undefined,
    description: form.get("description") ?? "",
    parentId: form.get("parentId"),
  });
  if (!parsed.success) back({ error: parsed.error.issues.map((i) => i.message).join("; ") });

  let saved;
  try {
    saved = await saveCategory(prisma, id, parsed.data);
  } catch (e) {
    back({ error: errorText(e) });
  }
  // Auto-sync on save; failures are recorded on the category and shown in the list.
  await pushCategoryChange(syncContext(), saved.id);
  revalidatePath("/categories");
  back({ msg: `Saved “${saved.name}”` });
}

export async function deleteCategoryAction(form: FormData) {
  const id = String(form.get("id"));
  const cat = await prisma.category.findUnique({ where: { id } });
  if (!cat) back({});
  const res = await removeCategory(syncContext(), id);
  if (!res.ok) back({ error: res.error });
  revalidatePath("/categories");
  back({ msg: `Deleted "${cat.name}"` });
}
export async function retryCategoryAction(form: FormData) {
  await syncCategory(syncContext(), String(form.get("id"))).catch(() => {});
  back({});
}
