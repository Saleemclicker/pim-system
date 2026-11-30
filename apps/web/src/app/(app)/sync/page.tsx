import Link from "next/link";
import { DownloadCloud, UploadCloud } from "lucide-react";
import type { Prisma } from "@pim/db";
import { Card, EmptyState, Flash, PageHeader } from "@/components/ui";
import { prisma, wooStoreUrl } from "@/lib/server";
import { SubmitButton } from "@/components/submit-button";
import { importAction, pushAllAction } from "./actions";

export default async function SyncPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const where: Prisma.SyncLogWhereInput = {};
  if (sp.errors === "1") where.ok = false;
  if (sp.entity) where.entityId = sp.entity;
  if (sp.type) where.entityType = sp.type;
  const [logs, total, failed] = await Promise.all([
    prisma.syncLog.findMany({ where, orderBy: { createdAt: "desc" }, take: 150 }),
    prisma.syncLog.count(),
    prisma.syncLog.count({ where: { ok: false } }),
  ]);

  const filterLink = (label: string, params: Record<string, string>) => {
    const active = Object.entries(params).every(([k, v]) => sp[k] === v) && (Object.keys(params).length > 0 || (!sp.errors && !sp.type && !sp.entity));
    return (
      <Link
        href={`/sync?${new URLSearchParams(params)}`}
        className={`rounded-md px-2.5 py-1 text-xs font-medium ${active ? "bg-fg text-page" : "bg-surface-3 text-fg-3 hover:bg-surface-4"}`}
      >
        {label}
      </Link>
    );
  };

  return (
    <>
      <PageHeader title="Sync" subtitle={<>PIM is the source of truth; every change is pushed to <span className="font-mono">{wooStoreUrl()}</span>.</>} />
      <Flash message={sp.msg} />
      <Flash message={sp.error} tone="error" />

      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <Card title="Import from WooCommerce">
          <p className="mb-4 text-sm text-fg-3">
            Pull of categories, attributes, terms and products. Matches by WooCommerce ID, then SKU/slug - no duplicates. Records with edits you have not pushed yet are kept, not overwritten.
          </p>
          <form action={importAction} className="space-y-3">
            <label className="flex items-start gap-2 text-sm text-fg-2">
              <input type="checkbox" name="overwriteLocal" className="mt-0.5" />
              <span>Overwrite PIM records that have unpushed edits (otherwise they are kept and listed)</span>
            </label>
            <SubmitButton pendingText="Importing…" variant="secondary">
              <DownloadCloud className="size-4" /> Import from WooCommerce
            </SubmitButton>
          </form>
        </Card>
        <Card title="Push everything">
          <p className="mb-4 text-sm text-fg-3">
            Re-push all categories (parents first), attributes and products (grouped last). Products also sync automatically on every save.
          </p>
          <form action={pushAllAction}>
            <SubmitButton pendingText="Pushing…">
              <UploadCloud className="size-4" /> Push everything
            </SubmitButton>
          </form>
        </Card>
      </div>

      <Card
        title={`Sync log · ${total} calls · ${failed} failed`}
        actions={
          <div className="flex gap-1.5">
            {filterLink("All", {})}
            {filterLink("Errors", { errors: "1" })}
            {filterLink("Products", { type: "product" })}
            {filterLink("Categories", { type: "category" })}
            {filterLink("Attributes", { type: "attribute" })}
            {filterLink("Import", { type: "import" })}
          </div>
        }
      >
        {logs.length === 0 ? (
          <EmptyState>No WooCommerce calls recorded yet.</EmptyState>
        ) : (
          <div className="divide-y divide-line-soft">
            {logs.map((l) => (
              <details key={l.id} data-testid="log-row" className="group py-2">
                <summary className="flex cursor-pointer list-none items-center gap-3 text-sm">
                  <span className={`size-2 shrink-0 rounded-full ${l.ok ? "bg-emerald-500" : "bg-red-500"}`} />
                  <span className="w-36 shrink-0 text-xs tabular-nums text-fg-muted">{l.createdAt.toLocaleString()}</span>
                  <span className="w-16 shrink-0 font-mono text-xs font-semibold">{l.method}</span>
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg-2">{l.path}</span>
                  <span className="hidden w-56 shrink-0 truncate text-xs text-fg-3 md:block">{l.entityLabel ?? l.entityType}</span>
                  <span className={`w-10 shrink-0 text-right text-xs tabular-nums ${l.ok ? "text-fg-muted" : "font-semibold text-danger"}`}>{l.httpStatus ?? "ERR"}</span>
                  <span className="w-14 shrink-0 text-right text-xs tabular-nums text-fg-faint">{l.durationMs} ms</span>
                </summary>
                <div className="mt-2 grid gap-2 pl-5 md:grid-cols-2">
                  {l.error && <p className="text-xs text-danger md:col-span-2">{l.error}</p>}
                  <pre className="max-h-64 overflow-auto rounded-md bg-slate-900 p-3 text-[11px] text-slate-100">{pretty(l.request) ?? "(no body)"}</pre>
                  <pre className="max-h-64 overflow-auto rounded-md bg-surface-2 p-3 text-[11px] text-fg-2">{pretty(l.response) ?? "(no response)"}</pre>
                </div>
              </details>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}

function pretty(s: string | null) {
  if (!s) return null;
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
}
