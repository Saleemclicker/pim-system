import Link from "next/link";
import { RefreshCw, Trash2 } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { Button, buttonClass, Card, EmptyState, Field, Flash, PageHeader, SyncBadge } from "@/components/ui";
import { categoryTree, prisma } from "@/lib/server";
import { deleteCategoryAction, retryCategoryAction, saveCategoryAction } from "./actions";

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const tree = await categoryTree();
  const counts = Object.fromEntries(
    (await prisma.productCategory.groupBy({ by: ["categoryId"], _count: true })).map((c) => [c.categoryId, c._count]),
  );
  const editing = sp.edit ? tree.find((c) => c.id === sp.edit) : undefined;
  // a category cannot become a child of itself or its descendants
  const blocked = new Set<string>();
  if (editing) for (const c of tree) if (c.id === editing.id || c.path.startsWith(`${editing.path} > `)) blocked.add(c.id);

  return (
    <>
      <PageHeader title="Categories" subtitle="A hierarchical tree, synced to WooCommerce product categories (parents first)." />
      <Flash message={sp.msg} />
      <Flash message={sp.error} tone="error" />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card title={`${tree.length} categories`}>
          {tree.length === 0 ? (
            <EmptyState>No categories yet. Create the first one →</EmptyState>
          ) : (
            <ul className="divide-y divide-line-soft">
              {tree.map((c) => (
                <li key={c.id} data-testid="category-row" data-depth={c.depth} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1" style={{ paddingLeft: c.depth * 22 }}>
                    <p className="truncate text-sm font-medium">
                      {c.depth > 0 && <span className="mr-1 text-slate-300">└</span>}
                      {c.name}
                    </p>
                    <p className="text-xs text-fg-muted">
                      /{c.slug} · {counts[c.id] ?? 0} products{c.wooId ? ` · Woo #${c.wooId}` : ""}
                    </p>
                    {c.syncError && <p className="text-xs text-danger">{c.syncError}</p>}
                  </div>
                  <SyncBadge status={c.syncStatus} title={c.syncError} />
                  {c.syncStatus !== "synced" && (
                    <form action={retryCategoryAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <button className={buttonClass("ghost", "px-2")} title="Retry sync" aria-label={`Retry sync ${c.name}`}><RefreshCw className="size-4" /></button>
                    </form>
                  )}
                  <Link href={`/categories?edit=${c.id}`} className={buttonClass("ghost", "px-2.5 py-1.5")}>Edit</Link>
                  <ConfirmButton
                    action={deleteCategoryAction}
                    fields={{ id: c.id }}
                    title={`Delete category “${c.name}”?`}
                    message="It is deleted in WooCommerce too. Its sub-categories move up one level; products keep their other categories."
                    triggerLabel={`Delete ${c.name}`}
                    triggerVariant="ghost"
                    triggerClassName="px-2 text-danger"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={editing ? `Edit “${editing.name}”` : "New category"}>
          <form action={saveCategoryAction} className="space-y-4" key={editing?.id ?? "new"}>
            {editing && <input type="hidden" name="id" value={editing.id} />}
            <Field label="Name" htmlFor="cat-name">
              <input id="cat-name" name="name" type="text" required defaultValue={editing?.name} />
            </Field>
            <Field label="Slug" htmlFor="cat-slug" hint="Leave empty to derive from the name.">
              <input id="cat-slug" name="slug" type="text" defaultValue={editing?.slug} />
            </Field>
            <Field label="Parent" htmlFor="cat-parent">
              <select id="cat-parent" name="parentId" defaultValue={editing?.parentId ?? ""}>
                <option value="">— none (top level) —</option>
                {tree.filter((c) => !blocked.has(c.id)).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Description" htmlFor="cat-desc">
              <textarea id="cat-desc" name="description" rows={3} defaultValue={editing?.description} />
            </Field>
            <div className="flex gap-2">
              <Button type="submit">{editing ? "Save category" : "Add category"}</Button>
              {editing && <Link href="/categories" className={buttonClass("secondary")}>Cancel</Link>}
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}
