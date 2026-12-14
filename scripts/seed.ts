// Loads the demo catalog into the PIM and pushes it to WooCommerce.
// Usage: npm run db:seed [-- --no-sync]
// Idempotent. Re-running overwrites manual edits to DEMO-* records.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createPrisma } from "../packages/db/src/client";
import { DEMO_CATALOG, seedCatalog, syncSeededCatalog, wooClientFromEnv } from "../packages/woo/src";

// Single .env at the repo root. Values already set in the environment win.
const rootEnv = resolve(import.meta.dirname, "..", ".env");
if (existsSync(rootEnv)) {
  const preset = { ...process.env };
  process.loadEnvFile(rootEnv);
  Object.assign(process.env, preset);
}

const prisma = createPrisma();
try {
  let seeded: Awaited<ReturnType<typeof seedCatalog>> | null = null;
  try {
    seeded = await seedCatalog(prisma, DEMO_CATALOG);
  } catch (e) {
    console.error(`Seeding the PIM failed: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }

  if (seeded) {
    const [products, variations] = await Promise.all([
      prisma.product.count({ where: { sku: { startsWith: "DEMO-" } } }),
      prisma.variation.count({ where: { sku: { startsWith: "DEMO-" } } }),
    ]);
    console.log(`PIM: demo catalog ready (${products} products, ${variations} variations).`);

    if (process.argv.includes("--no-sync")) {
      console.log("Skipped WooCommerce push (--no-sync).");
    } else {
      let woo: ReturnType<typeof wooClientFromEnv> | null = null;
      try {
        woo = wooClientFromEnv(process.env, { timeoutMs: 10_000 });
      } catch (e) {
        console.log(
          `WooCommerce is not configured (${e instanceof Error ? e.message : String(e)}). ` +
            "The PIM is seeded; set WOO_URL / WOO_CONSUMER_KEY / WOO_CONSUMER_SECRET in .env and use Sync -> Push all.",
        );
      }
      if (woo) {
        const results = await syncSeededCatalog({ prisma, woo }, DEMO_CATALOG, seeded);
        let failed = false;
        for (const p of DEMO_CATALOG.products) {
          const r = results[p.key]!;
          if (r.ok) console.log(`  OK      ${p.fields.sku} -> WooCommerce #${r.wooId}`);
          else {
            failed = true;
            console.log(`  FAILED  ${p.fields.sku}: ${r.error}`);
          }
        }
        if (failed) {
          console.log(
            'Some products were not pushed. Is WooCommerce running (npm run woo:up)? They are saved in the PIM with sync status "error" - use Retry on the product page or Sync -> Push all.',
          );
        }
      }
    }
  }
} finally {
  await prisma.$disconnect();
}
