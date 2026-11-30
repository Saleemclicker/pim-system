import { describe, expect, it } from "vitest";
import { WooClient, WooError, wooClientFromEnv } from "./client";

describe("WooClient against the local WooCommerce", () => {
  const client = wooClientFromEnv();

  it("authenticates (OAuth1 over HTTP) for GET with query params", async () => {
    const products = await client.get<unknown[]>("products", { per_page: 1, search: "a b&c" });
    expect(Array.isArray(products)).toBe(true);
  });

  it("authenticates write calls (POST/PUT/DELETE)", async () => {
    const slug = `int-auth-${Date.now()}`;
    const cat = await client.post<{ id: number; name: string }>("products/categories", { name: slug, slug });
    const upd = await client.put<{ name: string }>(`products/categories/${cat.id}`, { name: `${slug}-x` });
    expect(upd.name).toBe(`${slug}-x`);
    await client.delete(`products/categories/${cat.id}`, { force: true });
  });

  it("rejects bad credentials with a 401 WooError", async () => {
    const bad = new WooClient({ url: process.env.WOO_URL!, consumerKey: "ck_bad", consumerSecret: "cs_bad" });
    const err = (await bad.get("products").catch((e: unknown) => e)) as WooError;
    expect(err).toBeInstanceOf(WooError);
    expect(err.status).toBe(401);
  });
});
