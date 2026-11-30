import { describe, expect, it } from "vitest";
import { DEFAULT_ALLOWED_ORIGINS, corsHeaders, parseAllowedOrigins, serverActionHosts } from "./cors";

describe("parseAllowedOrigins", () => {
  it("defaults to the production hosts (HTTPS only) plus local dev URLs", () => {
    const list = parseAllowedOrigins(undefined);
    expect(list).toEqual(DEFAULT_ALLOWED_ORIGINS);
    expect(list).toContain("https://pim.intalix.in");
    expect(list).toContain("https://piapi.intalix.in");
    expect(list).toContain("http://localhost:3000");
    expect(list).not.toContain("http://pim.intalix.in");
  });

  it("uses CORS_ALLOWED_ORIGINS when set, normalising case and trailing slashes", () => {
    expect(parseAllowedOrigins(" https://A.example.com/ , http://localhost:5173 ,, ")).toEqual([
      "https://a.example.com",
      "http://localhost:5173",
    ]);
  });

  it("ignores entries that are not http(s) origins", () => {
    expect(parseAllowedOrigins("*, javascript:alert(1), https://ok.example.com/path")).toEqual([]);
  });
});

describe("corsHeaders", () => {
  const allowed = ["https://pim.intalix.in", "http://localhost:3000"];

  it("echoes an allowed origin with credentials and Vary: Origin", () => {
    const h = corsHeaders("https://pim.intalix.in", allowed)!;
    expect(h.get("Access-Control-Allow-Origin")).toBe("https://pim.intalix.in");
    expect(h.get("Access-Control-Allow-Credentials")).toBe("true");
    expect(h.get("Vary")).toBe("Origin");
    expect(h.get("Access-Control-Allow-Methods")).toContain("OPTIONS");
    expect(h.get("Access-Control-Allow-Headers")).toContain("Content-Type");
  });

  it("matches origins case-insensitively but never a wildcard or a lookalike host", () => {
    expect(corsHeaders("HTTPS://PIM.INTALIX.IN", allowed)).not.toBeNull();
    expect(corsHeaders("https://pim.intalix.in.evil.com", allowed)).toBeNull();
    expect(corsHeaders("http://pim.intalix.in", allowed)).toBeNull(); // HTTP not allowed for prod
    expect(corsHeaders("null", allowed)).toBeNull();
    expect(corsHeaders(null, allowed)).toBeNull();
  });
});

describe("serverActionHosts", () => {
  it("turns origins into host[:port] entries for Next.js serverActions.allowedOrigins", () => {
    expect(serverActionHosts(["https://pim.intalix.in", "http://localhost:3000"])).toEqual([
      "pim.intalix.in",
      "localhost:3000",
    ]);
  });
});
