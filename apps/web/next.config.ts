import type { NextConfig } from "next";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { allowedOrigins, serverActionHosts } from "./src/lib/cors";
import { SERVER_ACTION_BODY_LIMIT } from "./src/lib/limits";

// Single .env at the repo root, shared by all workspaces. Values already set (e.g. by Playwright) win.
const rootEnv = resolve(process.cwd(), "..", "..", ".env");
if (existsSync(rootEnv)) {
  const preset = { ...process.env };
  process.loadEnvFile(rootEnv);
  Object.assign(process.env, preset);
}

const config: NextConfig = {
  transpilePackages: ["@pim/core", "@pim/db", "@pim/woo"],
  serverExternalPackages: ["@prisma/client", ".prisma/client"],
  images: { unoptimized: true },
  devIndicators: false,
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    // Server actions compare Origin with Host; allow the deployed front-end/API hosts and dev URLs
    // (needed behind a reverse proxy that rewrites Host). Same list as the /api CORS policy.
    serverActions: { allowedOrigins: serverActionHosts(allowedOrigins()), bodySizeLimit: SERVER_ACTION_BODY_LIMIT },
  },
};
export default config;
