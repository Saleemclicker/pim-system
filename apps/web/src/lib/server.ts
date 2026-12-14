import "server-only";
import { getPrisma } from "@pim/db";
import { wooClientFromEnv, type SyncContext } from "@pim/woo";

export const prisma = getPrisma();

export function syncContext(): SyncContext {
  return { prisma, woo: wooClientFromEnv() };
}

export const wooStoreUrl = () => process.env.WOO_URL ?? "http://localhost:8088";

/** Category tree flattened in display order with depth. */
export async function categoryTree() {
  const all = await prisma.category.findMany({ orderBy: { name: "asc" } });
  const byParent = new Map<string | null, typeof all>();
  for (const c of all) byParent.set(c.parentId, [...(byParent.get(c.parentId) ?? []), c]);
  const out: ((typeof all)[number] & { depth: number; path: string })[] = [];
  const walk = (parentId: string | null, depth: number, prefix: string) => {
    for (const c of byParent.get(parentId) ?? []) {
      const path = prefix ? `${prefix} > ${c.name}` : c.name;
      out.push({ ...c, depth, path });
      walk(c.id, depth + 1, path);
    }
  };
  walk(null, 0, "");
  // orphans (parent missing) at root
  for (const c of all) if (!out.some((o) => o.id === c.id)) out.push({ ...c, depth: 0, path: c.name });
  return out;
}

export function errorText(e: unknown): string {
  if (e && typeof e === "object" && "code" in e && (e as { code: string }).code === "P2002") {
    const target = (e as { meta?: { target?: string[] | string } }).meta?.target;
    return `Already exists (${Array.isArray(target) ? target.join(", ") : target ?? "unique field"})`;
  }
  return e instanceof Error ? e.message : String(e);
}
