import type { NextConfig } from "next";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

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
};
export default config;
