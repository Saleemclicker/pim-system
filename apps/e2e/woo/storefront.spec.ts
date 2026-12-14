import { expect, test } from "@playwright/test";
import { createPrisma } from "@pim/db";
import { wooClientFromEnv } from "@pim/woo";
import { seedAndSyncE2ECatalog } from "../support/catalog";

/**
 * Proves, in a real browser, that data pushed by the PIM sync engine is what shoppers and
 * WooCommerce admins actually see.
 */
const prisma = createPrisma();

test.beforeAll(async () => {
  const { results } = await seedAndSyncE2ECatalog({ prisma, woo: wooClientFromEnv() });
  for (const [name, r] of Object.entries(results)) expect(r.error, `${name} sync`).toBeNull();
});
test.afterAll(() => prisma.$disconnect());

test("simple product page shows PIM price, SKU, category and stock", async ({ page }) => {
  await page.goto("/product/e2e-mug/");
  await expect(page.getByRole("heading", { name: "E2E Mug", level: 1 })).toBeVisible();
  await expect(page.getByText("$12.50").first()).toBeVisible();
  await expect(page.getByText("E2E-MUG")).toBeVisible();
  await expect(page.getByRole("link", { name: "E2E Kitchen" }).first()).toBeVisible();
  await expect(page.getByText(/25 in stock/i)).toBeVisible();
  await page.screenshot({ path: "test-results/proof/woo-simple-product.png", fullPage: true });
});

test("variable product exposes PIM attributes and per-variation prices", async ({ page }) => {
  await page.goto("/product/e2e-tee/");
  await expect(page.getByRole("heading", { name: "E2E Tee", level: 1 })).toBeVisible();
  const colorSelect = page.locator("select#pa_e2ecolor");
  const sizeSelect = page.locator("select#pa_e2esize");
  await expect(colorSelect.locator("option")).toHaveText(["Choose an option", "Red", "Blue"]);
  await expect(sizeSelect.locator("option")).toHaveText(["Choose an option", "S", "M"]);

  await colorSelect.selectOption("blue");
  await sizeSelect.selectOption("m");
  await expect(page.locator(".woocommerce-variation-price")).toContainText("$22.00");
  await expect(page.getByText("E2E-TEE-BLUE-M")).toBeVisible();
  await page.screenshot({ path: "test-results/proof/woo-variable-product.png", fullPage: true });
});

test("grouped product lists its PIM-linked children", async ({ page }) => {
  await page.goto("/product/e2e-gift-set/");
  await expect(page.getByRole("heading", { name: "E2E Gift Set", level: 1 })).toBeVisible();
  const group = page.locator("form.grouped_form, .woocommerce-grouped-product-list").first();
  await expect(group.getByRole("link", { name: "E2E Mug", exact: true }).last()).toBeVisible();
  await expect(group.getByRole("link", { name: "E2E Tee", exact: true }).last()).toBeVisible();
  await page.screenshot({ path: "test-results/proof/woo-grouped-product.png", fullPage: true });
});

test("WooCommerce admin shows the PIM global attributes and categories hierarchy", async ({ page }) => {
  await page.goto("/wp-login.php");
  await page.fill("#user_login", "admin");
  await page.fill("#user_pass", "admin");
  await page.click("#wp-submit");
  await page.waitForURL(/wp-admin/);

  await page.goto("/wp-admin/edit.php?post_type=product&page=product_attributes");
  await expect(page.getByRole("cell", { name: /E2E Color/ }).first()).toBeVisible();
  await expect(page.getByText(/Red,\s*Blue|Blue,\s*Red/).first()).toBeVisible();
  await page.screenshot({ path: "test-results/proof/woo-admin-attributes.png", fullPage: true });

  await page.goto("/wp-admin/edit-tags.php?taxonomy=product_cat&post_type=product&s=E2E");
  await page.screenshot({ path: "test-results/proof/woo-admin-categories.png", fullPage: true });
  await page.getByRole("link", { name: "E2E T-Shirts", exact: true }).click();
  await expect(page.locator("#parent option:checked")).toHaveText(/E2E Apparel/);
});
