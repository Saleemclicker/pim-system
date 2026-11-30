import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { wooClientFromEnv } from "@pim/woo";
import { expectSynced, login, nav, RUN, WOO_URL, wooIdOnPage } from "../support/pim";

/**
 * The full PIM workflow through the UI, checking WooCommerce after each step.
 * Serial: later steps reuse what earlier steps created.
 */
test.describe.configure({ mode: "serial" });

const woo = wooClientFromEnv();
const name = {
  parentCat: `UI Apparel ${RUN}`,
  childCat: `UI Hoodies ${RUN}`,
  attr: `UI Fabric ${RUN}`,
  scarf: `UI Scarf ${RUN}`,
  hoodie: `UI Hoodie ${RUN}`,
  bundle: `UI Bundle ${RUN}`,
};
const sku = { scarf: `UI-SCARF-${RUN}`, hoodie: `UI-HOODIE-${RUN}`, bundle: `UI-BUNDLE-${RUN}` };
const ids: Record<string, string> = {};
const wooIds: Record<string, number> = {};

let page: Page;
let context: BrowserContext;
test.beforeAll(async ({ browser }) => {
  context = await browser.newContext();
  page = await context.newPage();
  await login(page);
});
test.afterAll(async () => {
  for (const id of Object.values(wooIds)) await woo.delete(`products/${id}`, { force: true }).catch(() => {});
  await context.close();
});

async function proof(file: string) {
  await page.screenshot({ path: `test-results/proof/${file}.png`, fullPage: true });
}

test("categories: create a parent and a child; both sync", async () => {
  await nav(page, "Categories");

  await page.getByLabel("Name").fill(name.parentCat);
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByTestId("category-row").filter({ hasText: name.parentCat })).toContainText("Synced");

  await page.getByLabel("Name").fill(name.childCat);
  await page.getByLabel("Parent").selectOption({ label: name.parentCat });
  await page.getByRole("button", { name: "Add category" }).click();
  const child = page.getByTestId("category-row").filter({ hasText: name.childCat });
  await expect(child).toContainText("Synced");
  await expect(child).toHaveAttribute("data-depth", "1");
  await proof("pim-categories");
});

test("attributes: create a global attribute with terms; it syncs", async () => {
  await nav(page, "Attributes");
  await page.getByLabel("Name").fill(name.attr);
  await page.getByLabel("Terms (one per line)").fill("Cotton\nWool");
  await page.getByRole("button", { name: "Add attribute" }).click();
  const row = page.getByTestId("attribute-row").filter({ hasText: name.attr });
  await expect(row).toContainText("Synced");
  await expect(row).toContainText("Cotton");
  await expect(row).toContainText("Wool");
  await proof("pim-attributes");
});

test("custom fields: define Brand", async () => {
  await nav(page, "Custom fields");
  if (!(await page.getByTestId("field-row").filter({ hasText: "brand" }).count())) {
    await page.getByLabel("Key").fill("brand");
    await page.getByLabel("Label").fill("Brand");
    await page.getByRole("button", { name: "Add field" }).click();
  }
  await expect(page.getByTestId("field-row").filter({ hasText: "brand" })).toBeVisible();
});

test("simple product: create, auto-sync on save, visible in the shop", async () => {
  await nav(page, "Products");
  await page.getByRole("link", { name: "New product" }).click();
  await expect(page.getByRole("heading", { name: "New product", level: 1 })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill(name.scarf);
  await page.getByLabel("SKU", { exact: true }).fill(sku.scarf);
  await page.getByLabel("Status", { exact: true }).selectOption("publish");
  await page.getByLabel("Description", { exact: true }).fill("Warm knitted scarf.");
  await page.getByLabel("Regular price").fill("15");
  await page.getByLabel("Image URL").fill("https://placehold.co/600x600/f59e0b/ffffff.png?text=Scarf");
  await page.getByRole("button", { name: "Add image" }).click();
  await page.getByRole("checkbox", { name: name.parentCat }).check();
  await page.getByLabel("Brand").fill("Acme");
  await page.getByRole("button", { name: "Save" }).click();

  await expectSynced(page);
  await expect(page.getByTestId("completeness")).toContainText("100%");
  ids.scarf = page.url().split("/").pop()!;
  wooIds.scarf = await wooIdOnPage(page);
  await proof("pim-simple-product");

  const remote = await woo.get<{ regular_price: string; meta_data: { key: string; value: string }[] }>(`products/${wooIds.scarf}`);
  expect(remote.regular_price).toBe("15.00");
  expect(remote.meta_data.find((m) => m.key === "pim_brand")?.value).toBe("Acme");

  const shop = await context.newPage();
  await shop.goto(`${WOO_URL}/?p=${wooIds.scarf}`);
  await expect(shop.getByRole("heading", { name: name.scarf, level: 1 })).toBeVisible();
  await expect(shop.getByText("$15.00").first()).toBeVisible();
  await shop.close();
});

test("editing the price auto-syncs the change to WooCommerce", async () => {
  await page.getByLabel("Regular price").fill("18.5");
  await page.getByRole("button", { name: "Save" }).click();
  await expectSynced(page);
  await expect
    .poll(async () => (await woo.get<{ regular_price: string }>(`products/${wooIds.scarf}`)).regular_price)
    .toBe("18.50");
});

test("incomplete published product is saved but not pushed, with a clear reason", async () => {
  await page.goto("/products/new");
  await page.getByLabel("Name", { exact: true }).fill(`UI Incomplete ${RUN}`);
  await page.getByLabel("SKU", { exact: true }).fill(`UI-INC-${RUN}`);
  await page.getByLabel("Status", { exact: true }).selectOption("publish");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("sync-status")).toContainText("Missing: description, image, category, price");
  await expect(page.getByTestId("completeness")).toContainText("33%");
  await expect(page.getByRole("button", { name: "Retry sync" })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete product" }).click();
  await expect(page).toHaveURL(/\/products$/);
});

test("variable product: generate variations from attribute terms and push them", async () => {
  await page.goto("/products/new");
  await page.getByLabel("Name", { exact: true }).fill(name.hoodie);
  await page.getByLabel("SKU", { exact: true }).fill(sku.hoodie);
  await page.getByLabel("Type", { exact: true }).selectOption("variable");
  await page.getByLabel("Status", { exact: true }).selectOption("publish");
  await page.getByLabel("Description", { exact: true }).fill("Heavyweight hoodie.");
  await page.getByLabel("Image URL").fill("https://placehold.co/600x600/0ea5e9/ffffff.png?text=Hoodie");
  await page.getByRole("button", { name: "Add image" }).click();
  await page.getByRole("checkbox", { name: name.childCat }).check();
  await page.getByLabel("Add attribute").selectOption({ label: name.attr });
  const attr = page.getByTestId("product-attribute").filter({ hasText: name.attr });
  await attr.getByRole("checkbox", { name: "Cotton" }).check();
  await attr.getByRole("checkbox", { name: "Wool" }).check();
  await attr.getByRole("checkbox", { name: "Used for variations" }).check();
  await page.getByRole("button", { name: "Save" }).click();
  // Not complete yet (no variations) → saved, not pushed.
  await expect(page.getByTestId("sync-status")).toContainText("variations");

  await page.getByRole("button", { name: "Generate variations" }).click();
  const rows = page.getByTestId("variation-row");
  await expect(rows).toHaveCount(2);
  await rows.nth(0).getByLabel("Regular price").fill("40");
  await rows.nth(1).getByLabel("Regular price").fill("45");
  await page.getByRole("button", { name: "Save variations" }).click();

  await expectSynced(page);
  ids.hoodie = page.url().split("/").pop()!;
  wooIds.hoodie = await wooIdOnPage(page);
  await proof("pim-variable-product");

  const vars = await woo.get<{ sku: string; regular_price: string }[]>(`products/${wooIds.hoodie}/variations`);
  expect(vars.map((v) => v.regular_price).sort()).toEqual(["40.00", "45.00"]);
  expect(vars.map((v) => v.sku).sort()).toEqual([`${sku.hoodie}-COTTON`, `${sku.hoodie}-WOOL`]);
});

test("grouped product: link existing products", async () => {
  await page.goto("/products/new");
  await page.getByLabel("Name", { exact: true }).fill(name.bundle);
  await page.getByLabel("SKU", { exact: true }).fill(sku.bundle);
  await page.getByLabel("Type", { exact: true }).selectOption("grouped");
  await page.getByLabel("Description", { exact: true }).fill("Scarf + hoodie.");
  await page.getByRole("checkbox", { name: `${name.scarf} (${sku.scarf})` }).check();
  await page.getByRole("checkbox", { name: `${name.hoodie} (${sku.hoodie})` }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expectSynced(page);
  wooIds.bundle = await wooIdOnPage(page);
  const remote = await woo.get<{ grouped_products: number[] }>(`products/${wooIds.bundle}`);
  expect(remote.grouped_products.sort()).toEqual([wooIds.scarf, wooIds.hoodie].sort());
});

test("products list: search, filter by type, sync status and completeness are shown", async () => {
  await nav(page, "Products");
  await page.getByPlaceholder("Search name or SKU").fill(RUN);
  await page.getByLabel("Type", { exact: true }).selectOption("variable");
  await page.getByRole("button", { name: "Filter" }).click();
  const rows = page.getByTestId("product-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(name.hoodie);
  await expect(rows.first()).toContainText("Synced");
  await expect(rows.first()).toContainText("100%");
  await proof("pim-products-list");
});

test("sync log records every WooCommerce call", async () => {
  await nav(page, "Sync");
  await expect(page.getByRole("heading", { name: "Sync", level: 1 })).toBeVisible();
  await expect(page.getByTestId("log-row").filter({ hasText: sku.scarf }).first()).toBeVisible();
  await expect(page.getByTestId("log-row").filter({ hasText: "PUT" }).first()).toBeVisible();
  await proof("pim-sync-log");
});

test("delete moves the product to the WooCommerce trash", async () => {
  await page.goto(`/products/${ids.scarf}`);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete product" }).click();
  await expect(page).toHaveURL(/\/products$/);
  expect((await woo.get<{ status: string }>(`products/${wooIds.scarf}`)).status).toBe("trash");
});

test("import pulls products created directly in WooCommerce", async () => {
  const external = await woo.post<{ id: number }>("products", {
    name: `UI External ${RUN}`, sku: `UI-EXT-${RUN}`, type: "simple", regular_price: "9.99",
  });
  wooIds.external = external.id;
  await nav(page, "Sync");
  await page.getByRole("button", { name: "Import from WooCommerce" }).click();
  await expect(page.getByRole("status")).toContainText("Imported", { timeout: 120_000 });
  await page.goto(`/products?q=UI-EXT-${RUN}`);
  await expect(page.getByTestId("product-row")).toContainText(`UI External ${RUN}`);
});

test("CSV export contains products and CSV import updates them", async () => {
  await nav(page, "Import / Export");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export CSV" }).click();
  const csv = await (await download).createReadStream().then(async (s) => {
    const chunks: Buffer[] = [];
    for await (const c of s) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString("utf8");
  });
  expect(csv.split("\n")[0]).toContain("sku");
  expect(csv).toContain(sku.hoodie);

  const header = "type,sku,name,status,regular_price,description,categories";
  const row = `simple,UI-CSV-${RUN},UI Csv ${RUN},draft,7.25,From CSV,${name.parentCat}`;
  await page.getByLabel("CSV file").setInputFiles({ name: "import.csv", mimeType: "text/csv", buffer: Buffer.from(`${header}\n${row}\n`) });
  await page.getByRole("button", { name: "Import CSV" }).click();
  await expect(page.getByRole("status")).toContainText("1 created");
  await page.goto(`/products?q=UI-CSV-${RUN}`);
  const r = page.getByTestId("product-row");
  await expect(r).toContainText(`UI Csv ${RUN}`);
  await expect(r).toContainText("Synced");
  await proof("pim-import-export");
});

test("dashboard summarises catalog health", async () => {
  await nav(page, "Dashboard");
  for (const label of ["Products", "Synced", "Sync errors", "Avg. completeness"]) {
    await expect(page.getByTestId("stat").filter({ hasText: label })).toBeVisible();
  }
  await proof("pim-dashboard");
});
