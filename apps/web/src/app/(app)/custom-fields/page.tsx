import { Trash2 } from "lucide-react";
import { Button, buttonClass, Card, EmptyState, Field, Flash, PageHeader } from "@/components/ui";
import { prisma } from "@/lib/server";
import { deleteFieldAction, saveFieldAction } from "./actions";

export default async function CustomFieldsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const fields = await prisma.customFieldDef.findMany({
    orderBy: { position: "asc" },
    include: { _count: { select: { values: true } } },
  });
  return (
    <>
      <PageHeader
        title="Custom fields"
        subtitle={
          <>
            PIM-only properties (brand, material…). Synced to WooCommerce as product meta{" "}
            <code className="font-mono">pim_&lt;key&gt;</code>.
          </>
        }
      />
      <Flash message={sp.msg} />
      <Flash message={sp.error} tone="error" />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card title={`${fields.length} fields`}>
          {fields.length === 0 ? (
            <EmptyState>No custom fields yet.</EmptyState>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="pb-2">Key</th>
                  <th className="pb-2">Label</th>
                  <th className="pb-2">Type</th>
                  <th className="pb-2">Values</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fields.map((f) => (
                  <tr key={f.id} data-testid="field-row">
                    <td className="py-2.5 font-mono text-xs">{f.key}</td>
                    <td className="py-2.5">{f.label}</td>
                    <td className="py-2.5">
                      {f.type}
                      {f.type === "select" && (
                        <span className="text-xs text-slate-500"> ({(JSON.parse(f.options) as string[]).join(", ")})</span>
                      )}
                    </td>
                    <td className="py-2.5 text-slate-500">{f._count.values}</td>
                    <td className="py-2.5 text-right">
                      <form action={deleteFieldAction}>
                        <input type="hidden" name="id" value={f.id} />
                        <button className={buttonClass("ghost", "px-2 text-red-600")} aria-label={`Delete ${f.key}`}>
                          <Trash2 className="size-4" />
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="New field">
          <form action={saveFieldAction} className="space-y-4">
            <Field label="Key" htmlFor="cf-key" hint="lowercase, e.g. brand → meta pim_brand">
              <input id="cf-key" name="key" type="text" required pattern="[a-z][a-z0-9_]*" />
            </Field>
            <Field label="Label" htmlFor="cf-label">
              <input id="cf-label" name="label" type="text" required />
            </Field>
            <Field label="Type" htmlFor="cf-type">
              <select id="cf-type" name="type" defaultValue="text">
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="boolean">Yes / No</option>
                <option value="select">Select</option>
              </select>
            </Field>
            <Field label="Options (comma separated)" htmlFor="cf-options" hint="Only for Select fields.">
              <input id="cf-options" name="options" type="text" />
            </Field>
            <Button type="submit">Add field</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
