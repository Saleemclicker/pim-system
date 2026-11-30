import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, RefreshCw } from "lucide-react";
import { completeness, variationIssues } from "@pim/core";
import { loadProduct } from "@pim/db";
import { Button, buttonClass, Card, Flash, PageHeader, SyncBadge, TypePill } from "@/components/ui";
import { prisma, wooStoreUrl } from "@/lib/server";
import { retrySyncAction } from "../actions";
import { DeleteProductButton } from "../delete-button";
import { loadFormOptions, toPayload } from "../form-data";
import { ProductForm } from "../product-form";
import { VariationsEditor, type VariationRowView } from "../variations-editor";

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const [row, product] = await Promise.all([prisma.product.findUnique({ where: { id } }), loadProduct(prisma, id)]);
  if (!row || !product) notFound();
  const options = await loadFormOptions(id);
  const c = completeness(product);
  const logs = await prisma.syncLog.findMany({ where: { entityId: id }, orderBy: { createdAt: "desc" }, take: 8 });

  const variationRows: VariationRowView[] = product.variations.map((v) => ({
    id: v.id,
    sku: v.sku,
    regularPrice: v.regularPrice ?? "",
    salePrice: v.salePrice ?? "",
    manageStock: v.manageStock,
    stockQuantity: v.stockQuantity?.toString() ?? "",
    stockStatus: v.stockStatus,
    imageUrl: v.imageUrl ?? "",
    termIds: v.options.map((o) => o.term.id),
    remove: false,
    label: v.options.map((o) => o.term.name).join(" / ") || "(no options)",
    wooId: v.wooId,
  }));

  return (
    <>
      <PageHeader
        title={product.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{product.sku}</span> <TypePill type={product.type} />
            <span className="capitalize">{product.status}</span>
          </span>
        }
        actions={
          <>
            <Link href="/products" className={buttonClass("secondary")}>All products</Link>
            <DeleteProductButton id={id} />
          </>
        }
      />
      <Flash message={sp.msg} />
      <Flash message={sp.error} tone="error" />

      <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-6">
          <ProductForm key={row.updatedAt.toISOString()} initial={toPayload(product)} options={options} />
          {product.type === "variable" && (
            <VariationsEditor
              key={variationRows.map((r) => `${r.id}:${r.wooId}`).join(",")}
              productId={id}
              rows={variationRows}
              canGenerate={product.attributes.some((a) => a.usedForVariations && a.terms.length > 0)}
              issues={variationIssues(product).map((i) => `${i.sku}: ${i.message}`)}
            />
          )}
        </div>

        <aside className="space-y-6 xl:sticky xl:top-8 xl:self-start">
          <Card title="WooCommerce sync">
            <div data-testid="sync-status" className="space-y-3 text-sm">
              {row.syncStatus === "synced" && (
                <p className="flex items-center gap-2 font-medium text-emerald-700">
                  <CheckCircle2 className="size-4" /> Synced to WooCommerce
                </p>
              )}
              {row.syncStatus === "error" && (
                <div className="space-y-1">
                  <p className="flex items-center gap-2 font-medium text-red-700">
                    <AlertTriangle className="size-4" /> Sync failed
                  </p>
                  <p className="break-words text-red-700">{row.syncError}</p>
                </div>
              )}
              {(row.syncStatus === "pending" || row.syncStatus === "never") && (
                <p className="flex items-center gap-2 font-medium text-amber-700">
                  <Clock className="size-4" /> {row.syncStatus === "pending" ? "Changes not pushed yet" : "Not synced yet"}
                </p>
              )}
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-slate-600">
                <dt>Status</dt>
                <dd><SyncBadge status={row.syncStatus} /></dd>
                <dt>WooCommerce ID</dt>
                <dd data-testid="woo-id">{row.wooId ? `#${row.wooId}` : "—"}</dd>
                <dt>Last pushed</dt>
                <dd>{row.lastSyncedAt ? row.lastSyncedAt.toLocaleString() : "never"}</dd>
              </dl>
              <div className="flex flex-wrap gap-2">
                {row.syncStatus !== "synced" && (
                  <form action={retrySyncAction}>
                    <input type="hidden" name="id" value={id} />
                    <Button type="submit" variant="secondary"><RefreshCw className="size-4" /> Retry sync</Button>
                  </form>
                )}
                {row.wooId && (
                  <a href={`${wooStoreUrl()}/?p=${row.wooId}`} target="_blank" rel="noreferrer" className={buttonClass("ghost")}>
                    <ExternalLink className="size-4" /> View in store
                  </a>
                )}
              </div>
            </div>
          </Card>

          <Card title="Data quality">
            <div data-testid="completeness" className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-slate-600">Completeness</span>
                <span className={`text-2xl font-semibold tabular-nums ${c.score === 100 ? "text-emerald-600" : "text-amber-600"}`}>{c.score}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div className={`h-full ${c.score === 100 ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${c.score}%` }} />
              </div>
              {c.missing.length > 0 ? (
                <p className="text-xs text-slate-600">Missing: {c.missing.join(", ")}</p>
              ) : (
                <p className="text-xs text-emerald-700">Ready to publish.</p>
              )}
            </div>
          </Card>

          <Card title="Recent sync activity">
            {logs.length === 0 ? (
              <p className="text-xs text-slate-500">No calls yet.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {logs.map((l) => (
                  <li key={l.id} className="flex items-center gap-2">
                    <span className={`size-1.5 shrink-0 rounded-full ${l.ok ? "bg-emerald-500" : "bg-red-500"}`} />
                    <span className="font-mono">{l.method}</span>
                    <span className="truncate text-slate-600">{l.path}</span>
                    <span className="ml-auto shrink-0 text-slate-400">{l.httpStatus ?? "—"}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link href={`/sync?entity=${id}`} className="mt-3 inline-block text-xs text-brand-600 hover:underline">Full log →</Link>
          </Card>
        </aside>
      </div>
    </>
  );
}
