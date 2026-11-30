export const dynamic = "force-dynamic";

/** Unauthenticated liveness probe (e.g. for the piapi host / load balancer). Reveals no data. */
export function GET() {
  return Response.json({ ok: true, service: "pim" }, { headers: { "cache-control": "no-store" } });
}
