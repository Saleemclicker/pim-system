"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { importFromWoo, syncAll } from "@pim/woo";
import { errorText, syncContext } from "@/lib/server";

export async function importAction(form: FormData) {
  let msg: string;
  try {
    const s = await importFromWoo(syncContext(), { overwriteLocal: form.get("overwriteLocal") === "on" });
    msg =
      `Imported ${s.products} products, ${s.variations} variations, ${s.categories} categories, ` +
      `${s.attributes} attributes (${s.terms} terms).` +
      (s.keptLocal.length
        ? ` Kept ${s.keptLocal.length} with unpushed PIM edits (${s.keptLocal.slice(0, 3).join(", ")}${s.keptLocal.length > 3 ? ", ..." : ""}); tick "Overwrite" to replace them.`
        : "") +
      (s.skipped.length ? ` Skipped ${s.skipped.length}: ${s.skipped.slice(0, 3).join("; ")}` : "");
  } catch (e) {
    redirect(`/sync?error=${encodeURIComponent(`Import failed: ${errorText(e)}`)}`);
  }
  revalidatePath("/", "layout");
  redirect(`/sync?msg=${encodeURIComponent(msg)}`);
}

export async function pushAllAction() {
  const s = await syncAll(syncContext());
  revalidatePath("/", "layout");
  const msg = `Pushed ${s.categories} categories, ${s.attributes} attributes, ${s.products} products.`;
  if (s.failed.length) {
    redirect(`/sync?error=${encodeURIComponent(`${msg} ${s.failed.length} failed: ${s.failed.slice(0, 3).join("; ")}`)}`);
  }
  redirect(`/sync?msg=${encodeURIComponent(msg)}`);
}
