import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock, Gauge, Package } from "lucide-react";
import { completeness } from "@pim/core";
import { productInclude, toDomainProduct } from "@pim/db";
import { Card, CompletenessBar, PageHeader, SyncBadge } from "@/components/ui";
import { prisma } from "@/lib/server";

export default async function Dashboard() {
  const [rows, categories, attributes, logs, byType] = await Promise.all([
    prisma.product.findMany({ include: productInclude }),
    prisma.category.count(),
    prisma.attribute.count(),
    prisma.syncLog.findMany({ orderBy: { createdAt: "desc" }, take: 8 }),
    prisma.product.groupBy({ by: ["type"], _count: true }),
  ]);
  const scored = rows.map((r) => ({ r, c: completeness(toDomainProduct(r)) }));
  const count = (s: string) => rows.filter((r) => r.syncStatus === s).length;
  const avg = scored.length ? Math.round(scored.reduce((s, x) => s + x.c.score, 0) / scored.length) : 0;
  const attention = scored
    .filter((x) => x.r.syncStatus === "error" || x.c.score < 100)
    .sort((a, b) => Number(b.r.syncStatus === "error") - Number(a.r.syncStatus === "error") || a.c.score - b.c.score)
    .slice(0, 6);
  const variations = rows.reduce((s, r) => s + r.variations.length, 0);

  const stats = [
    { label: "Products", value: rows.length, sub: byType.map((t) => `${t._count} ${t.type}`).join(" · ") || "none yet", icon: Package, tone: "text-brand-600 bg-brand-50" },
    { label: "Synced", value: count("synced"), sub: `${variations} variations`, icon: CheckCircle2, tone: "text-emerald-600 bg-emerald-50" },
    { label: "Pending", value: count("pending") + count("never"), sub: "not pushed yet", icon: Clock, tone: "text-amber-600 bg-amber-50" },
    { label: "Sync errors", value: count("error"), sub: "need attention", icon: AlertTriangle, tone: "text-red-600 bg-red-50" },
    { label: "Avg. completeness", value: `${avg}%`, sub: `${categories} categories · ${attributes} attributes`, icon: Gauge, tone: "text-sky-600 bg-sky-50" },
  ];

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Catalog health and WooCommerce synchronisation at a glance." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} data-testid="stat" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{s.label}</p>
              <span className={`rounded-md p-1.5 ${s.tone}`}><s.icon className="size-4" /></span>
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{s.value}</p>
            <p className="mt-0.5 truncate text-xs text-slate-500">{s.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Needs attention">
          {attention.length === 0 ? (
            <p className="text-sm text-slate-500">Everything is complete and synced. 🎉</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {attention.map(({ r, c }) => (
                <li key={r.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/products/${r.id}`} className="truncate text-sm font-medium hover:text-brand-600">{r.name}</Link>
                    <p className="truncate text-xs text-slate-500">{r.syncError ?? `Missing: ${c.missing.join(", ")}`}</p>
                  </div>
                  <CompletenessBar score={c.score} />
                  <SyncBadge status={r.syncStatus} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Latest WooCommerce calls">
          {logs.length === 0 ? (
            <p className="text-sm text-slate-500">No sync activity yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {logs.map((l) => (
                <li key={l.id} className="flex items-center gap-2">
                  <span className={`size-2 shrink-0 rounded-full ${l.ok ? "bg-emerald-500" : "bg-red-500"}`} />
                  <span className="w-14 shrink-0 font-mono text-xs">{l.method}</span>
                  <span className="truncate text-slate-700">{l.entityLabel ?? l.path}</span>
                  <span className="ml-auto shrink-0 text-xs text-slate-400">{l.createdAt.toLocaleTimeString()}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
