"use client";
import { useActionState, useState } from "react";
import { Wand2 } from "lucide-react";
import { Button, Card, TableRegion } from "@/components/ui";
import { generateVariationsAction, saveVariationsAction, type FormState, type VariationRowPayload } from "./actions";

export interface VariationRowView extends VariationRowPayload {
  label: string;
  wooId: number | null;
}

const initial: FormState = { errors: {}, message: null };

export function VariationsEditor({
  productId,
  rows: initialRows,
  canGenerate,
  issues = [],
}: {
  productId: string;
  rows: VariationRowView[];
  canGenerate: boolean;
  issues?: string[];
}) {
  const [rows, setRows] = useState(initialRows);
  const [state, action, pending] = useActionState(saveVariationsAction, initial);
  const update = (i: number, patch: Partial<VariationRowView>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Card
      title={`Variations (${rows.length})`}
      actions={
        <form action={generateVariationsAction}>
          <input type="hidden" name="id" value={productId} />
          <Button type="submit" variant="secondary" disabled={!canGenerate} title={canGenerate ? "" : "Save the product with attributes marked “Used for variations” first"}>
            <Wand2 className="size-4" /> Generate variations
          </Button>
        </form>
      }
    >
      <div id="variations" />
      {issues.length > 0 && (
        <div data-testid="variation-issues" role="alert" className="mb-4 rounded-md border border-warning-line bg-warning-soft px-3 py-2 text-sm text-warning">
          <p className="font-medium">Some variations no longer match this product's attributes:</p>
          <ul className="mt-1 list-disc pl-5">
            {issues.map((m) => <li key={m}>{m}</li>)}
          </ul>
          <p className="mt-1">
            Click <strong>Generate variations</strong> to rebuild them from the current attributes (matching variations keep their SKU and prices), or remove the listed rows and save.
          </p>
        </div>
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">
          No variations yet. Select the terms of each attribute, tick <em>Used for variations</em>, save, then click{" "}
          <strong>Generate variations</strong> to create every combination.
        </p>
      ) : (
        <form action={action} className="space-y-4">
          <input type="hidden" name="productId" value={productId} />
          <input type="hidden" name="payload" value={JSON.stringify(rows)} />
          {state.message && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{state.message}</p>}
          <TableRegion label="Variations">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-fg-muted">
                <tr>
                  <th className="pb-2 pr-3">Variation</th>
                  <th className="pb-2 pr-3">SKU</th>
                  <th className="pb-2 pr-3">Price</th>
                  <th className="pb-2 pr-3">Sale</th>
                  <th className="pb-2 pr-3">Stock</th>
                  <th className="pb-2 pr-2">Woo</th>
                  <th className="pb-2 text-center" title="Remove"><span className="sr-only">Remove</span>✕</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {rows.map((r, i) => (
                  <tr key={r.id ?? r.sku} data-testid="variation-row" className={r.remove ? "opacity-40" : ""}>
                    <td className="py-2 pr-3 font-medium whitespace-nowrap">
                      {r.label}
                      {state.errors[`row${i}`] && <p className="text-xs font-normal text-danger">{state.errors[`row${i}`]}</p>}
                    </td>
                    <td className="py-2 pr-3">
                      <input aria-label="SKU" type="text" value={r.sku} onChange={(e) => update(i, { sku: e.target.value })} className="min-w-32" />
                    </td>
                    <td className="py-2 pr-3">
                      <input aria-label="Regular price" type="text" inputMode="decimal" placeholder="0.00" value={r.regularPrice} onChange={(e) => update(i, { regularPrice: e.target.value })} className="w-20" />
                    </td>
                    <td className="py-2 pr-3">
                      <input aria-label="Sale price" type="text" inputMode="decimal" value={r.salePrice} onChange={(e) => update(i, { salePrice: e.target.value })} className="w-20" />
                    </td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <input
                          aria-label="Manage stock"
                          type="checkbox"
                          checked={r.manageStock}
                          onChange={(e) => update(i, { manageStock: e.target.checked })}
                        />
                        {r.manageStock ? (
                          <input aria-label="Stock quantity" type="number" min={0} value={r.stockQuantity} onChange={(e) => update(i, { stockQuantity: e.target.value })} className="w-20" />
                        ) : (
                          <select aria-label="Stock status" value={r.stockStatus} onChange={(e) => update(i, { stockStatus: e.target.value })} className="w-28 px-2">
                            <option value="instock">In stock</option>
                            <option value="outofstock">Out of stock</option>
                            <option value="onbackorder">Backorder</option>
                          </select>
                        )}
                      </div>
                    </td>
                    <td className="py-2 pr-2 text-xs text-fg-muted">{r.wooId ? `#${r.wooId}` : "—"}</td>
                    <td className="py-2">
                      <input aria-label="Remove" type="checkbox" checked={r.remove} onChange={(e) => update(i, { remove: e.target.checked })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableRegion>
          <Button type="submit" disabled={pending}>{pending ? "Saving & syncing…" : "Save variations"}</Button>
        </form>
      )}
    </Card>
  );
}
