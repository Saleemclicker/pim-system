import { Download, Upload } from "lucide-react";
import { CSV_COLUMNS } from "@pim/core";
import { buttonClass, Card, Flash, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { prisma } from "@/lib/server";
import { importCsvAction } from "./actions";

const SAMPLE = `type,sku,parent_sku,name,status,regular_price,categories,images,attributes,children,meta:brand
simple,MUG-01,,Coffee Mug,publish,12.50,Home > Kitchen,https://placehold.co/600.png,,,Acme
variable,TEE-01,,Basic Tee,publish,,Apparel > T-Shirts,https://placehold.co/600.png,Color*=Red|Blue; Size*=S|M,,
variation,TEE-01-RED-S,TEE-01,,,20,,,Color=Red; Size=S,,
variation,TEE-01-BLUE-M,TEE-01,,,22,,,Color=Blue; Size=M,,
grouped,SET-01,,Starter Set,draft,,,,,MUG-01 | TEE-01,`;

export default async function ImportExportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const fields = await prisma.customFieldDef.findMany({ select: { key: true } });
  return (
    <>
      <PageHeader title="Import / Export" subtitle="Bulk-edit the catalog as a spreadsheet. Rows are matched by SKU; only the columns you include are changed." />
      <Flash message={sp.msg} />
      <Flash message={sp.error} tone="error" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Export">
          <p className="mb-4 text-sm text-slate-600">One row per product and per variation, including categories, images, attributes and custom fields.</p>
          <a href="/api/export" download className={buttonClass("secondary")}>
            <Download className="size-4" /> Export CSV
          </a>
        </Card>
        <Card title="Import">
          <form action={importCsvAction} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="csv-file" className="block font-medium text-slate-700">CSV file</label>
              <input id="csv-file" name="file" type="file" accept=".csv,text/csv" required className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium" />
            </div>
            <SubmitButton pendingText="Importing & syncing…">
              <Upload className="size-4" /> Import CSV
            </SubmitButton>
          </form>
        </Card>
        <Card title="Format" className="lg:col-span-2">
          <div className="space-y-3 text-sm text-slate-600">
            <p>
              Columns: <span className="font-mono text-xs">{[...CSV_COLUMNS, ...fields.map((f) => `meta:${f.key}`)].join(", ")}</span>
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li><b>categories</b>: paths like <code>Apparel &gt; T-Shirts</code>, several separated by <code>|</code> (missing ones are created)</li>
              <li><b>attributes</b>: <code>Color*=Red|Blue; Size=S</code>, where <code>*</code> means “used for variations”. Variation rows use <code>Color=Red; Size=S</code></li>
              <li><b>children</b>: SKUs of linked products for grouped products</li>
              <li><b>meta:&lt;key&gt;</b>: custom field values</li>
            </ul>
            <pre className="overflow-x-auto rounded-md bg-slate-900 p-3 text-[11px] text-slate-100">{SAMPLE}</pre>
          </div>
        </Card>
      </div>
    </>
  );
}
