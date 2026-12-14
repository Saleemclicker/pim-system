import Link from "next/link";
import { Plus, RefreshCw } from "lucide-react";
import { completeness } from "@pim/core";
import { productInclude, toDomainProduct, type Prisma } from "@pim/db";
import { Button, buttonClass, CompletenessBar, EmptyState, Flash, PageHeader, SyncBadge, TableRegion, TypePill } from "@/components/ui";
import { categoryTree, prisma } from "@/lib/server";
import { bulkSyncAction } from "./actions";

type SP = Record<string, string | undefined>;

export default async function ProductsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const where: Prisma.ProductWhereInput = {};
  if (sp.q) where.OR = [{ name: { contains: sp.q } }, { sku: { contains: sp.q } }, { variations: { some: { sku: { contains: sp.q } } } }];
  if (sp.type) where.type = sp.type;
  if (sp.sync) where.syncStatus = sp.sync;
  if (sp.status) where.status = sp.status;
  if (sp.category) where.categories = { some: { categoryId: sp.category } };

  const [rows, tree] = await Promise.all([
    prisma.product.findMany({ where, include: productInclude, orderBy: { updatedAt: "desc" }, take: 500 }),
    categoryTree(),
  ]);
  let items = rows.map((r) => ({ row: r, c: completeness(toDomainProduct(r)) }));
  if (sp.quality === "incomplete") items = items.filter((i) => i.c.score < 100);
  if (sp.quality === "complete") items = items.filter((i) => i.c.score === 100);

  return (
    <>
      <PageHeader
        title="Products"
        subtitle={`${items.length} product${items.length === 1 ? "" : "s"}`}
        actions={
          <Link href="/products/new" className={buttonClass("primary")}>
            <Plus className="size-4" /> New product
          </Link>
        }
      />
      <Flash message={sp.msg} />

      <form method="get" className="mb-4 grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[2fr_repeat(5,minmax(0,1fr))_auto]">
        <input type="search" name="q" placeholder="Search name or SKU" defaultValue={sp.q} aria-label="Search" />
        <select name="type" aria-label="Type" defaultValue={sp.type ?? ""}>
          <option value="">All types</option>
          <option value="simple">Simple</option>
          <option value="variable">Variable</option>
          <option value="grouped">Grouped</option>
        </select>
        <select name="category" aria-label="Category" defaultValue={sp.category ?? ""}>
          <option value="">All categories</option>
          {tree.map((c) => (
            <option key={c.id} value={c.id}>{`${"– ".repeat(c.depth)}${c.name}`}</option>
          ))}
        </select>
        <select name="sync" aria-label="Sync status" defaultValue={sp.sync ?? ""}>
          <option value="">Any sync state</option>
          <option value="synced">Synced</option>
          <option value="pending">Pending</option>
          <option value="error">Error</option>
          <option value="never">Not synced</option>
        </select>
        <select name="status" aria-label="Publish status" defaultValue={sp.status ?? ""}>
          <option value="">Any status</option>
          <option value="publish">Published</option>
          <option value="draft">Draft</option>
          <option value="private">Private</option>
        </select>
        <select name="quality" aria-label="Completeness" defaultValue={sp.quality ?? ""}>
          <option value="">Any completeness</option>
          <option value="incomplete">Incomplete</option>
          <option value="complete">100% complete</option>
        </select>
        <Button type="submit" variant="secondary">Filter</Button>
      </form>

      {items.length === 0 ? (
        <EmptyState>
          No products match. <Link href="/products/new" className="text-link hover:underline">Create one</Link> or import from WooCommerce on the Sync page.
        </EmptyState>
      ) : (
        <form action={bulkSyncAction} className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
          <div className="flex items-center justify-between border-b border-line-soft px-4 py-2.5">
            <span className="text-xs text-fg-muted">Select products to push them again.</span>
            <Button type="submit" variant="secondary" className="py-1.5">
              <RefreshCw className="size-4" /> Sync selected
            </Button>
          </div>
          <TableRegion label="Products">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-fg-muted">
              <tr>
                <th className="w-10 px-4 py-2.5" />
                <th className="px-2 py-2.5">Product</th>
                <th className="px-2 py-2.5">Type</th>
                <th className="px-2 py-2.5">Price</th>
                <th className="px-2 py-2.5">Status</th>
                <th className="px-2 py-2.5">Completeness</th>
                <th className="px-2 py-2.5">Sync</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {items.map(({ row: p, c }) => {
                const prices = p.variations.map((v) => Number(v.regularPrice)).filter((n) => !isNaN(n) && n > 0);
                const price =
                  p.type === "simple"
                    ? p.regularPrice ? `$${p.regularPrice}` : "—"
                    : p.type === "variable" && prices.length
                      ? `$${Math.min(...prices).toFixed(2)}–${Math.max(...prices).toFixed(2)}`
                      : "—";
                return (
                  <tr key={p.id} data-testid="product-row" className="hover:bg-surface-2/60">
                    <td className="px-4 py-3">
                      <input type="checkbox" name="ids" value={p.id} aria-label={`Select ${p.name}`} />
                    </td>
                    <td className="px-2 py-3">
                      <div className="flex items-center gap-3">
                        {p.images[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={[...p.images].sort((a, b) => a.position - b.position)[0]!.url} alt="" className="size-9 rounded-md border border-line object-cover" />
                        ) : (
                          <div className="size-9 rounded-md border border-dashed border-line-strong" />
                        )}
                        <div className="min-w-0">
                          <Link href={`/products/${p.id}`} className="font-medium text-fg hover:text-link">{p.name}</Link>
                          <p className="font-mono text-xs text-fg-muted">
                            {p.sku}
                            {p.type === "variable" && ` · ${p.variations.length} variations`}
                            {p.type === "grouped" && ` · ${p.children.length} linked`}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-3"><TypePill type={p.type} /></td>
                    <td className="px-2 py-3 tabular-nums">{price}</td>
                    <td className="px-2 py-3 capitalize text-fg-3">{p.status}</td>
                    <td className="px-2 py-3" title={c.missing.length ? `Missing: ${c.missing.join(", ")}` : "Complete"}>
                      <CompletenessBar score={c.score} />
                    </td>
                    <td className="px-2 py-3"><SyncBadge status={p.syncStatus} title={p.syncError} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </TableRegion>
        </form>
      )}
    </>
  );
}
