import { jwtVerify, SignJWT } from "jose";

// Edge-compatible (used by middleware), so no node:crypto here.

export const SESSION_COOKIE = "pim_session";
const WEEK = 60 * 60 * 24 * 7;

function key(secret: string | undefined) {
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(secret);
}

/** Constant-time string comparison. */
export function checkPassword(given: string, expected: string | undefined): boolean {
  if (!expected || !given) return false;
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export async function createSessionToken(secret = process.env.SESSION_SECRET, ttlSeconds = WEEK): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(now)
    .setExpirationTime(now + ttlSeconds)
    .sign(key(secret));
}

export async function verifySessionToken(token: string | undefined, secret = process.env.SESSION_SECRET): Promise<boolean> {
  if (!token) return false;
  try {
    await jwtVerify(token, key(secret), { algorithms: ["HS256"] });
    return true;
  } catch {
    return false;
  }
}

export const sessionMaxAge = WEEK;
