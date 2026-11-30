import { describe, expect, it, vi } from "vitest";
import { WooClient, WooError, type WooCallLog } from "./client";

function mockFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } }),
  );
}

const base = { url: "http://shop.test/", consumerKey: "ck_x", consumerSecret: "cs_x" };

describe("WooClient", () => {
  it("sends signed requests to /wp-json/wc/v3 with JSON body", async () => {
    const fetch = mockFetch(201, { id: 5 });
    const client = new WooClient({ ...base, fetch });
    const res = await client.post<{ id: number }>("products", { name: "A" });

    expect(res).toEqual({ id: 5 });
    const [url, init] = fetch.mock.calls[0]!;
    const u = new URL(String(url));
    expect(u.origin + u.pathname).toBe("http://shop.test/wp-json/wc/v3/products");
    expect(u.searchParams.get("oauth_consumer_key")).toBe("ck_x");
    expect(u.searchParams.get("oauth_signature")).toBeTruthy();
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ name: "A" });
  });

  it("throws WooError with WooCommerce error code/message/resource_id", async () => {
    const fetch = mockFetch(400, { code: "term_exists", message: "A term exists", data: { status: 400, resource_id: 42 } });
    const client = new WooClient({ ...base, fetch });
    const err = await client.post("products/categories", { name: "X" }).catch((e) => e);
    expect(err).toBeInstanceOf(WooError);
    expect(err).toMatchObject({ status: 400, code: "term_exists", message: "A term exists", resourceId: 42 });
  });

  it("reports every call to onCall (success and failure)", async () => {
    const calls: WooCallLog[] = [];
    const client = new WooClient({ ...base, fetch: mockFetch(404, { code: "x", message: "nope" }), onCall: (c) => void calls.push(c) });
    await client.get("products/1").catch(() => {});
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "GET", path: "products/1", httpStatus: 404, ok: false, error: "nope" });
    expect(calls[0]!.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("wraps network failures as WooError status 0", async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const client = new WooClient({ ...base, fetch });
    await expect(client.get("products")).rejects.toMatchObject({ status: 0, code: "network_error" });
  });

  it("getAll follows X-WP-TotalPages", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 1 }]), { status: 200, headers: { "x-wp-totalpages": "2" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 2 }]), { status: 200, headers: { "x-wp-totalpages": "2" } }));
    const client = new WooClient({ ...base, fetch });
    expect(await client.getAll("products")).toEqual([{ id: 1 }, { id: 2 }]);
    expect(new URL(String(fetch.mock.calls[1]![0])).searchParams.get("page")).toBe("2");
  });
});
