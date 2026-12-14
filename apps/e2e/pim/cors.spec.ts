import { expect, test } from "@playwright/test";

/** HTTP-level checks of the /api CORS policy against the running Next.js server. */
const ALLOWED = ["https://pim.intalix.in", "https://piapi.intalix.in", "http://localhost:3000"];

for (const origin of ALLOWED) {
  test(`preflight from ${origin} is allowed`, async ({ request }) => {
    const res = await request.fetch("/api/export", {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "GET" },
    });
    expect(res.status()).toBe(204);
    expect(res.headers()["access-control-allow-origin"]).toBe(origin);
    expect(res.headers()["access-control-allow-credentials"]).toBe("true");
    expect(res.headers()["vary"]).toContain("Origin");
  });
}

test("preflight from an unknown or plain-http production origin is rejected", async ({ request }) => {
  for (const origin of ["https://evil.example.com", "http://pim.intalix.in", "https://pim.intalix.in.evil.com"]) {
    const res = await request.fetch("/api/export", {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "GET" },
    });
    expect(res.status(), origin).toBe(403);
    expect(res.headers()["access-control-allow-origin"], origin).toBeUndefined();
  }
});

test("unauthenticated API call returns a CORS-readable 401 instead of a login redirect", async ({ request }) => {
  const res = await request.get("/api/export", { headers: { Origin: "https://pim.intalix.in" }, maxRedirects: 0 });
  expect(res.status()).toBe(401);
  expect(res.headers()["access-control-allow-origin"]).toBe("https://pim.intalix.in");
  expect(await res.json()).toEqual({ error: "Not signed in" });
});

test("health endpoint is public and carries CORS headers only for allowed origins", async ({ request }) => {
  const ok = await request.get("/api/health", { headers: { Origin: "https://piapi.intalix.in" } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toEqual({ ok: true, service: "pim" });
  expect(ok.headers()["access-control-allow-origin"]).toBe("https://piapi.intalix.in");

  const foreign = await request.get("/api/health", { headers: { Origin: "https://evil.example.com" } });
  expect(foreign.headers()["access-control-allow-origin"]).toBeUndefined();
});

test("pages still redirect to login (CORS applies to /api only)", async ({ request }) => {
  const res = await request.get("/products", { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(res.headers()["location"]).toMatch(/\/login$/);
  expect(res.headers()["access-control-allow-origin"]).toBeUndefined();
});
