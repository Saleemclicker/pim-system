// CORS policy for the PIM API routes (/api/*). Edge-safe: used by middleware.ts.
//
// Production front-ends are HTTPS only; plain-http origins are allowed only for local dev.
// Override the whole list with CORS_ALLOWED_ORIGINS="https://a.example,https://b.example".

export const DEFAULT_ALLOWED_ORIGINS = [
  "https://pim.intalix.in",
  "https://piapi.intalix.in",
  // local development (next dev) and the Playwright e2e server
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:3100",
  "http://127.0.0.1:3100",
];

const ORIGIN_RE = /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/;

/** Parses a comma-separated origin list; invalid entries (wildcards, paths, other schemes) are dropped. */
export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === "") return [...DEFAULT_ALLOWED_ORIGINS];
  return raw
    .split(",")
    .map((s) => s.trim().toLowerCase().replace(/\/+$/, ""))
    .filter((s) => ORIGIN_RE.test(s));
}

export const allowedOrigins = () => parseAllowedOrigins(process.env.CORS_ALLOWED_ORIGINS);

const ALLOW_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
const ALLOW_HEADERS = "Content-Type, Authorization, X-Requested-With";

/** CORS response headers for `origin`, or null when the origin is not allowed (exact match only). */
export function corsHeaders(origin: string | null, allowed: string[]): Headers | null {
  if (!origin) return null;
  const o = origin.toLowerCase();
  if (!allowed.includes(o)) return null;
  return new Headers({
    "Access-Control-Allow-Origin": o,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": ALLOW_METHODS,
    "Access-Control-Allow-Headers": ALLOW_HEADERS,
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  });
}

/** Next.js `serverActions.allowedOrigins` takes hosts (with port), not full origins. */
export function serverActionHosts(origins: string[]): string[] {
  return origins.map((o) => o.replace(/^https?:\/\//, ""));
}
