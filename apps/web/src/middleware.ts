import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { allowedOrigins, corsHeaders } from "@/lib/cors";

/** API routes that need no session (still subject to the CORS policy). */
const PUBLIC_API = new Set(["/api/health"]);

function withHeaders(res: NextResponse, headers: Headers | null) {
  headers?.forEach((value, key) => res.headers.set(key, value));
  return res;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const cors = isApi ? corsHeaders(req.headers.get("origin"), allowedOrigins()) : null;

  // CORS preflight: answered here, before auth (browsers never send cookies on preflight).
  if (isApi && req.method === "OPTIONS") {
    return cors ? new NextResponse(null, { status: 204, headers: cors }) : new NextResponse(null, { status: 403 });
  }

  if (isApi && PUBLIC_API.has(pathname)) return withHeaders(NextResponse.next(), cors);

  const ok = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return withHeaders(NextResponse.next(), cors);

  // APIs get a 401 (readable cross-origin thanks to the CORS headers); pages go to the login screen.
  if (isApi) {
    return withHeaders(NextResponse.json({ error: "Not signed in" }, { status: 401 }), cors);
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!login|_next/static|_next/image|favicon.ico).*)"],
};
