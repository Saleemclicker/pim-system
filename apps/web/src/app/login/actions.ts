"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { checkPassword, createSessionToken, SESSION_COOKIE, sessionMaxAge } from "@/lib/auth";

export async function loginAction(_prev: { error: string | null }, form: FormData): Promise<{ error: string | null }> {
  const password = String(form.get("password") ?? "");
  if (!checkPassword(password, process.env.ADMIN_PASSWORD)) return { error: "Incorrect password" };
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    maxAge: sessionMaxAge,
    // e.g. ".intalix.in" to share the session between pim.intalix.in and piapi.intalix.in
    domain: process.env.COOKIE_DOMAIN || undefined,
  });
  redirect("/");
}

export async function logoutAction() {
  (await cookies()).delete({ name: SESSION_COOKIE, path: "/", domain: process.env.COOKIE_DOMAIN || undefined });
  redirect("/login");
}
