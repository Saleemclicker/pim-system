import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

/** Walks up from `start` to the npm-workspaces root (package.json with "workspaces"). */
export function findRepoRoot(start = process.cwd()): string {
  let dir = resolve(start);
  for (;;) {
    const pkg = join(dir, "package.json");
    if (existsSync(pkg) && JSON.parse(readFileSync(pkg, "utf8")).workspaces) return dir;
    const parent = dirname(dir);
    if (parent === dir) return resolve(start);
    dir = parent;
  }
}

/**
 * Relative SQLite URLs ("file:./pim.db") are resolved against packages/db/prisma, exactly like the
 * Prisma CLI does, so the app, tests and CLI always hit the same file regardless of cwd.
 */
export function resolveDatabaseUrl(url: string | undefined, root = findRepoRoot()): string {
  const u = url ?? "file:./pim.db";
  if (!u.startsWith("file:.")) return u;
  return "file:" + join(root, "packages", "db", "prisma", u.slice("file:".length));
}

export function createPrisma(url?: string): PrismaClient {
  return new PrismaClient({ datasourceUrl: resolveDatabaseUrl(url ?? process.env.DATABASE_URL) });
}

const g = globalThis as unknown as { __pimPrisma?: PrismaClient };

/** Lazily-created singleton (survives Next.js dev hot reloads). */
export function getPrisma(): PrismaClient {
  return (g.__pimPrisma ??= createPrisma());
}

export type { PrismaClient };
