import { expect, test } from "@playwright/test";
import { login } from "../support/pim";

/** Behaviour of the UI polish: confirm dialog, deferred validation, dark mode, mobile nav. */

test("delete confirmation is a modal dialog that Cancel, Esc and a backdrop click all dismiss", async ({ page }) => {
  await login(page);
  await page.goto("/attributes");
  const trigger = page.getByRole("button", { name: /^Delete / }).first();
  test.skip((await trigger.count()) === 0, "no attributes to try the dialog on");

  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading")).toContainText("Delete attribute");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused(); // safe default
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(5, 5); // backdrop (light dismiss)
  await expect(dialog).toBeHidden();
});

test("required-field errors appear only after interaction and are exposed to assistive tech", async ({ page }) => {
  await login(page);
  await page.goto("/products/new");
  const name = page.getByLabel("Name", { exact: true });
  const nameMsg = page.getByText("Enter a product name.");

  await expect(nameMsg).toBeHidden(); // nothing on page load
  await expect(name).toHaveAttribute("aria-invalid", "false");

  await name.fill("x");
  await name.fill("");
  await name.blur();
  await expect(nameMsg).toBeVisible();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAttribute("aria-describedby", /name-invalid/);

  await name.fill("Fixed");
  await expect(name).toHaveAttribute("aria-invalid", "false");
  await expect(nameMsg).toBeHidden();

  const sku = page.getByLabel("SKU", { exact: true });
  await sku.fill("has space");
  await sku.blur();
  await expect(page.getByText(/Use letters, digits/)).toBeVisible();
});

test("dark colour scheme is honoured (tokens, native controls)", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "dark" });
  const page = await ctx.newPage();
  await login(page);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(11, 16, 32)");
  const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  expect(scheme).toBe("light dark");
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "light dark");
  await page.screenshot({ path: "test-results/proof/pim-dashboard-dark.png" });
  await page.goto("/products/new");
  await page.screenshot({ path: "test-results/proof/pim-product-form-dark.png", fullPage: true });
  await ctx.close();
});

test("phones get a disclosure menu instead of the sidebar", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await login(page);
  const mobileNav = page.getByRole("navigation", { name: "Main mobile" });
  await expect(mobileNav).toBeHidden();
  await page.getByText("Menu", { exact: true }).click();
  await expect(mobileNav).toBeVisible();
  await mobileNav.getByRole("link", { name: "Products", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Products", level: 1 })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0); // no horizontal page scroll; wide tables scroll inside their region
  await page.screenshot({ path: "test-results/proof/pim-products-mobile.png", fullPage: true });
  await ctx.close();
});
