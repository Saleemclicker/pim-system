"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { customFieldDefInput } from "@pim/core";
import { errorText, prisma } from "@/lib/server";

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
  await prisma.customFieldDef.delete({ where: { id: String(form.get("id")) } });
  revalidatePath("/custom-fields");
  back({ msg: "Field deleted (its values were removed from all products)." });
}
