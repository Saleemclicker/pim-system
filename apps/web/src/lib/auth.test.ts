import { describe, expect, it } from "vitest";
import { checkPassword, createSessionToken, verifySessionToken } from "./auth";

const secret = "x".repeat(40);

describe("auth", () => {
  it("accepts only the exact admin password", () => {
    expect(checkPassword("pim-admin", "pim-admin")).toBe(true);
    expect(checkPassword("pim-admi", "pim-admin")).toBe(false);
    expect(checkPassword("", "pim-admin")).toBe(false);
    expect(checkPassword("anything", undefined)).toBe(false);
  });

  it("round-trips a signed session token", async () => {
    const token = await createSessionToken(secret);
    expect(await verifySessionToken(token, secret)).toBe(true);
  });

  it("rejects tampered, foreign-secret, expired and missing tokens", async () => {
    const token = await createSessionToken(secret);
    expect(await verifySessionToken(token.slice(0, -2) + "xx", secret)).toBe(false);
    expect(await verifySessionToken(token, "y".repeat(40))).toBe(false);
    expect(await verifySessionToken(await createSessionToken(secret, -10), secret)).toBe(false);
    expect(await verifySessionToken(undefined, secret)).toBe(false);
  });

  it("refuses to sign with a short secret", async () => {
    await expect(createSessionToken("short")).rejects.toThrow(/SESSION_SECRET/);
  });
});
