"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { importFromWoo, syncAll } from "@pim/woo";
import { errorText, syncContext } from "@/lib/server";

export async function importAction() {
  let msg: string;
  try {
    const s = await importFromWoo(syncContext());
    msg =
      `Imported ${s.products} products, ${s.variations} variations, ${s.categories} categories, ` +
      `${s.attributes} attributes (${s.terms} terms).` +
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
