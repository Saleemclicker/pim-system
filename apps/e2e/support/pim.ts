import { expect, type Page } from "@playwright/test";

export const PIM_PASSWORD = "e2e-pass";
export const WOO_URL = process.env.WOO_URL ?? "http://localhost:8088";

export async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Password").fill(PIM_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
}

/** Short unique suffix per run so create-flows can be re-run against the same e2e database. */
export const RUN = Date.now().toString(36).slice(-5).toUpperCase();

export async function expectSynced(page: Page) {
  await expect(page.getByTestId("sync-status")).toContainText("Synced to WooCommerce", { timeout: 60_000 });
}

export async function wooIdOnPage(page: Page): Promise<number> {
  const text = await page.getByTestId("woo-id").innerText();
  return Number(text.replace(/\D/g, ""));
}

/** Clicks a sidebar link and waits until the destination page has rendered its heading. */
export async function nav(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

/** Opens the product's delete confirmation (native modal <dialog>) and confirms it. */
export async function confirmDelete(page: Page) {
  await page.getByRole("button", { name: "Delete product" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("WooCommerce trash");
  await dialog.getByRole("button", { name: "Delete product" }).click();
}
