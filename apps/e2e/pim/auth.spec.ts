import { expect, test } from "@playwright/test";
import { login } from "../support/pim";

test("unauthenticated visitors are sent to the login page", async ({ page }) => {
  await page.goto("/products");
  await expect(page).toHaveURL(/\/login/);
  await expect(page).toHaveScreenshot("login.png");
});

test("wrong password is rejected, right password opens the dashboard", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Password").fill("nope");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText("Incorrect password");

  await login(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
});
