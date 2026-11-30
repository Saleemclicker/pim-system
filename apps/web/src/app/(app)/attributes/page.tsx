import Link from "next/link";
import { RefreshCw, Trash2 } from "lucide-react";
import { Button, buttonClass, Card, EmptyState, Field, Flash, PageHeader, SyncBadge } from "@/components/ui";
import { prisma } from "@/lib/server";
import { deleteAttributeAction, retryAttributeAction, saveAttributeAction } from "./actions";

export default async function AttributesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const attributes = await prisma.attribute.findMany({
    orderBy: { name: "asc" },
    include: { terms: { orderBy: { position: "asc" } }, _count: { select: { products: true } } },
  });
  const editing = sp.edit ? attributes.find((a) => a.id === sp.edit) : undefined;

  return (
    <>
      <PageHeader
        title="Attributes"
        subtitle="Global attributes (Color, Size…) with their allowed terms. Synced to WooCommerce as pa_* taxonomies so values stay consistent across products."
      />
      <Flash message={sp.msg} />
      <Flash message={sp.error} tone="error" />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card title={`${attributes.length} attributes`}>
          {attributes.length === 0 ? (
            <EmptyState>No attributes yet. Add Color, Size, Material…</EmptyState>
          ) : (
            <ul className="divide-y divide-slate-100">
              {attributes.map((a) => (
                <li key={a.id} data-testid="attribute-row" className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {a.name} <span className="ml-1 font-mono text-xs font-normal text-slate-400">pa_{a.slug}</span>
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {a.terms.map((t) => (
                        <span key={t.id} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                          {t.name}
                        </span>
                      ))}
                      {a.terms.length === 0 && <span className="text-xs text-slate-400">no terms</span>}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500">
                      Used by {a._count.products} products{a.wooId ? ` · Woo #${a.wooId}` : ""}
                    </p>
                    {a.syncError && <p className="text-xs text-red-600">{a.syncError}</p>}
                  </div>
                  <SyncBadge status={a.syncStatus} title={a.syncError} />
                  {a.syncStatus !== "synced" && (
                    <form action={retryAttributeAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <button className={buttonClass("ghost", "px-2")} aria-label={`Retry sync ${a.name}`}>
                        <RefreshCw className="size-4" />
                      </button>
                    </form>
                  )}
                  <Link href={`/attributes?edit=${a.id}`} className={buttonClass("ghost", "px-2.5 py-1.5")}>
                    Edit
                  </Link>
                  <form action={deleteAttributeAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <button className={buttonClass("ghost", "px-2 text-red-600")} aria-label={`Delete ${a.name}`}>
                      <Trash2 className="size-4" />
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={editing ? `Edit “${editing.name}”` : "New attribute"}>
          <form action={saveAttributeAction} className="space-y-4" key={editing?.id ?? "new"}>
            {editing && <input type="hidden" name="id" value={editing.id} />}
            <Field label="Name" htmlFor="attr-name">
              <input id="attr-name" name="name" type="text" required defaultValue={editing?.name} />
            </Field>
            <Field label="Slug" htmlFor="attr-slug" hint="Max 28 characters (WooCommerce limit). Empty = from name.">
              <input id="attr-slug" name="slug" type="text" defaultValue={editing?.slug} />
            </Field>
            <Field
              label="Terms (one per line)"
              htmlFor="attr-terms"
              hint="Order here = display order in the shop. Removing a term removes it from WooCommerce."
            >
              <textarea id="attr-terms" name="terms" rows={6} defaultValue={editing?.terms.map((t) => t.name).join("\n")} />
            </Field>
            <div className="flex gap-2">
              <Button type="submit">{editing ? "Save attribute" : "Add attribute"}</Button>
              {editing && (
                <Link href="/attributes" className={buttonClass("secondary")}>
                  Cancel
                </Link>
              )}
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}
