"use client";
import { useActionState, useMemo, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { Button, Card, Field } from "@/components/ui";
import { saveProductAction, type FormState, type ProductFormPayload } from "./actions";

export interface FormOptions {
  categories: { id: string; name: string; depth: number }[];
  attributes: { id: string; name: string; terms: { id: string; name: string }[] }[];
  customFields: { key: string; label: string; type: string; options: string[] }[];
  linkable: { id: string; name: string; sku: string; type: string }[];
}

const initialState: FormState = { errors: {}, message: null };

export function ProductForm({ initial, options }: { initial: ProductFormPayload; options: FormOptions }) {
  const [state, action, pending] = useActionState(saveProductAction, initialState);
  const [p, setP] = useState<ProductFormPayload>(initial);
  const [imageUrl, setImageUrl] = useState("");
  const set = <K extends keyof ProductFormPayload>(k: K, v: ProductFormPayload[K]) => setP((x) => ({ ...x, [k]: v }));
  const err = (k: string) => state.errors[k];

  const unusedAttributes = useMemo(
    () => options.attributes.filter((a) => !p.attributes.some((pa) => pa.attributeId === a.id)),
    [options.attributes, p.attributes],
  );

  const toggle = (list: string[], id: string, on: boolean) => (on ? [...new Set([...list, id])] : list.filter((x) => x !== id));

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="payload" value={JSON.stringify(p)} />
      {state.message && (
        <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {state.message}
        </p>
      )}

      <Card title="General">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Name" htmlFor="name" error={err("name")} invalidMessage="Enter a product name." className="md:col-span-2">
            <input id="name" type="text" value={p.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} />
          </Field>
          <Field
            label="SKU"
            htmlFor="sku"
            error={err("sku")}
            invalidMessage="Required. Use letters, digits, “.”, “_” and “-” only."
            hint="Unique business key. Used to match products in WooCommerce."
          >
            <input id="sku" type="text" value={p.sku} onChange={(e) => set("sku", e.target.value)} required maxLength={64} pattern="[A-Za-z0-9._\-]+" autoComplete="off" spellCheck={false} />
          </Field>
          <Field label="Slug" htmlFor="slug" hint="Empty = derived from name">
            <input id="slug" type="text" value={p.slug} onChange={(e) => set("slug", e.target.value)} />
          </Field>
          <Field label="Type" htmlFor="type">
            <select id="type" value={p.type} onChange={(e) => set("type", e.target.value)}>
              <option value="simple">Simple product</option>
              <option value="variable">Variable product</option>
              <option value="grouped">Grouped product</option>
            </select>
          </Field>
          <Field label="Status" htmlFor="status" hint="Published products must be 100% complete to be pushed.">
            <select id="status" value={p.status} onChange={(e) => set("status", e.target.value)}>
              <option value="draft">Draft</option>
              <option value="publish">Published</option>
              <option value="private">Private</option>
            </select>
          </Field>
          <Field label="Description" htmlFor="description" className="md:col-span-2">
            <textarea id="description" rows={4} value={p.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <Field label="Short description" htmlFor="shortDescription" className="md:col-span-2">
            <textarea id="shortDescription" rows={2} value={p.shortDescription} onChange={(e) => set("shortDescription", e.target.value)} />
          </Field>
        </div>
      </Card>

      {p.type === "simple" && (
        <Card title="Pricing">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Regular price" htmlFor="regularPrice" error={err("regularPrice")}>
              <input id="regularPrice" type="text" inputMode="decimal" placeholder="0.00" value={p.regularPrice} onChange={(e) => set("regularPrice", e.target.value)} />
            </Field>
            <Field label="Sale price" htmlFor="salePrice" error={err("salePrice")}>
              <input id="salePrice" type="text" inputMode="decimal" placeholder="optional" value={p.salePrice} onChange={(e) => set("salePrice", e.target.value)} />
            </Field>
          </div>
        </Card>
      )}

      {p.type !== "grouped" && (
        <Card title="Inventory & shipping">
          <div className="grid gap-4 md:grid-cols-4">
            <label className="flex items-center gap-2 md:col-span-4">
              <input type="checkbox" checked={p.manageStock} onChange={(e) => set("manageStock", e.target.checked)} />
              Manage stock
            </label>
            {p.manageStock && (
              <Field label="Stock quantity" htmlFor="stockQuantity" error={err("stockQuantity")}>
                <input id="stockQuantity" type="number" min={0} value={p.stockQuantity} onChange={(e) => set("stockQuantity", e.target.value)} />
              </Field>
            )}
            <Field label="Stock status" htmlFor="stockStatus">
              <select id="stockStatus" value={p.stockStatus} onChange={(e) => set("stockStatus", e.target.value)}>
                <option value="instock">In stock</option>
                <option value="outofstock">Out of stock</option>
                <option value="onbackorder">On backorder</option>
              </select>
            </Field>
            {(["weight", "length", "width", "height"] as const).map((k) => (
              <Field key={k} label={`${k[0]!.toUpperCase()}${k.slice(1)} (${k === "weight" ? "kg" : "cm"})`} htmlFor={k} error={err(k)}>
                <input id={k} type="text" inputMode="decimal" value={p[k]} onChange={(e) => set(k, e.target.value)} />
              </Field>
            ))}
          </div>
        </Card>
      )}

      <Card title="Images" actions={<span className="text-xs text-fg-muted">Public URLs; WooCommerce downloads them.</span>}>
        <div className="space-y-3">
          {p.images.length > 0 && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {p.images.map((img, i) => (
                <li key={img.url + i} className="group relative overflow-hidden rounded-lg border border-line bg-surface-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt={img.alt} className="aspect-square w-full object-cover" />
                  {i === 0 && <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">Main</span>}
                  <button
                    type="button"
                    aria-label={`Remove image ${i + 1}`}
                    onClick={() => set("images", p.images.filter((_, j) => j !== i))}
                    className="absolute right-1.5 top-1.5 rounded-full bg-surface/90 p-1 shadow"
                  >
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <div className="flex-1">
              <label htmlFor="imageUrl" className="sr-only">Image URL</label>
              <input id="imageUrl" type="url" placeholder="https://…/image.png" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                if (!/^https?:\/\/\S+$/.test(imageUrl.trim())) return;
                set("images", [...p.images, { url: imageUrl.trim(), alt: p.name }]);
                setImageUrl("");
              }}
            >
              <ImagePlus className="size-4" /> Add image
            </Button>
          </div>
          {err("images") && <p className="text-xs text-danger">{err("images")}</p>}
        </div>
      </Card>

      <Card title="Categories">
        {options.categories.length === 0 ? (
          <p className="text-sm text-fg-muted">No categories yet. Create them under Categories.</p>
        ) : (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {options.categories.map((c) => (
              <label key={c.id} className="flex items-center gap-2" style={{ paddingLeft: c.depth * 18 }}>
                <input
                  type="checkbox"
                  checked={p.categoryIds.includes(c.id)}
                  onChange={(e) => set("categoryIds", toggle(p.categoryIds, c.id, e.target.checked))}
                />
                {c.name}
              </label>
            ))}
          </div>
        )}
      </Card>

      {p.type !== "grouped" && (
        <Card title="Attributes">
          <div className="space-y-4">
            {p.attributes.map((pa, idx) => {
              const def = options.attributes.find((a) => a.id === pa.attributeId);
              if (!def) return null;
              const update = (patch: Partial<typeof pa>) =>
                set("attributes", p.attributes.map((x, j) => (j === idx ? { ...x, ...patch } : x)));
              return (
                <div key={pa.attributeId} data-testid="product-attribute" className="rounded-lg border border-line p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-semibold">{def.name}</p>
                    <button
                      type="button"
                      className="text-xs text-danger hover:underline"
                      onClick={() => set("attributes", p.attributes.filter((_, j) => j !== idx))}
                    >
                      Remove
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {def.terms.map((t) => (
                      <label key={t.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={pa.termIds.includes(t.id)}
                          onChange={(e) => update({ termIds: toggle(pa.termIds, t.id, e.target.checked) })}
                        />
                        {t.name}
                      </label>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-5 border-t border-line-soft pt-3 text-fg-3">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={pa.visible} onChange={(e) => update({ visible: e.target.checked })} />
                      Visible on product page
                    </label>
                    {p.type === "variable" && (
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={pa.usedForVariations} onChange={(e) => update({ usedForVariations: e.target.checked })} />
                        Used for variations
                      </label>
                    )}
                  </div>
                </div>
              );
            })}
            <div className="max-w-xs">
              <label htmlFor="addAttribute" className="mb-1.5 block font-medium text-fg-2">Add attribute</label>
              <select
                id="addAttribute"
                value=""
                onChange={(e) => {
                  if (!e.target.value) return;
                  set("attributes", [
                    ...p.attributes,
                    { attributeId: e.target.value, termIds: [], visible: true, usedForVariations: p.type === "variable" },
                  ]);
                }}
              >
                <option value="">Choose…</option>
                {unusedAttributes.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
          </div>
        </Card>
      )}

      {p.type === "grouped" && (
        <Card title="Linked products">
          {options.linkable.length === 0 ? (
            <p className="text-sm text-fg-muted">Create some simple or variable products first.</p>
          ) : (
            <div className="grid gap-1.5 sm:grid-cols-2">
              {options.linkable.map((c) => (
                <label key={c.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={p.childIds.includes(c.id)} onChange={(e) => set("childIds", toggle(p.childIds, c.id, e.target.checked))} />
                  {`${c.name} (${c.sku})`}
                </label>
              ))}
            </div>
          )}
        </Card>
      )}

      {options.customFields.length > 0 && (
        <Card title="Custom fields">
          <div className="grid gap-4 md:grid-cols-2">
            {options.customFields.map((f) => {
              const id = `cf-${f.key}`;
              const value = p.customFields[f.key] ?? "";
              const change = (v: string) => set("customFields", { ...p.customFields, [f.key]: v });
              return (
                <Field key={f.key} label={f.label} htmlFor={id}>
                  {f.type === "select" ? (
                    <select id={id} value={value} onChange={(e) => change(e.target.value)}>
                      <option value="">—</option>
                      {f.options.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  ) : f.type === "boolean" ? (
                    <select id={id} value={value} onChange={(e) => change(e.target.value)}>
                      <option value="">—</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </select>
                  ) : (
                    <input id={id} type={f.type === "number" ? "number" : "text"} value={value} onChange={(e) => change(e.target.value)} />
                  )}
                </Field>
              );
            })}
          </div>
        </Card>
      )}

      <div className="sticky bottom-0 -mx-1 flex items-center gap-3 border-t border-line bg-[#f6f7fb]/95 px-1 py-4 backdrop-blur">
        <Button type="submit" disabled={pending}>{pending ? "Saving & syncing…" : "Save"}</Button>
        <span className="text-xs text-fg-muted">Saving pushes the product to WooCommerce automatically.</span>
      </div>
    </form>
  );
}
