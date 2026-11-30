import { expect, test } from "@playwright/test";
import { createPrisma } from "@pim/db";
import { wooClientFromEnv } from "@pim/woo";
import { seedAndSyncE2ECatalog } from "../support/catalog";
import { login } from "../support/pim";

/**
 * Screenshot baselines for UI regions whose content is deterministic (the seeded E2E catalog).
 * Volatile bits (WooCommerce ids, timestamps, live log) are masked.
 */
const prisma = createPrisma();
let teeId = "";

test.beforeAll(async () => {
  const { ids, results } = await seedAndSyncE2ECatalog({ prisma, woo: wooClientFromEnv() });
  expect(results.tee.error).toBeNull();
  teeId = ids.tee;
});
test.afterAll(() => prisma.$disconnect());

test("variable product: variations editor and sync panel", async ({ page }) => {
  await login(page);
  await page.goto(`/products/${teeId}`);
  await expect(page.getByTestId("sync-status")).toContainText("Synced to WooCommerce");

  const variations = page.locator("section").filter({ has: page.getByRole("heading", { name: /^Variations/ }) });
  await expect(variations.getByTestId("variation-row")).toHaveCount(4);
  await expect(variations).toHaveScreenshot("tee-variations.png", {
    mask: [variations.locator("td:nth-child(6)")], // Woo variation ids
  });

  const syncCard = page.locator("section").filter({ has: page.getByRole("heading", { name: "WooCommerce sync" }) });
  await expect(syncCard).toHaveScreenshot("tee-sync-card.png", {
    mask: [syncCard.locator("dd").nth(1), syncCard.locator("dd").nth(2)], // Woo id, last pushed
  });

  const quality = page.getByTestId("completeness");
  await expect(quality).toHaveScreenshot("tee-completeness.png");

  // Viewport shot of the top of the page for human review (layout, sticky sidebar).
  await page.screenshot({ path: "test-results/proof/pim-product-viewport.png" });
});
