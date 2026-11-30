import Link from "next/link";
import { PageHeader, buttonClass } from "@/components/ui";
import { ProductForm } from "../product-form";
import { emptyPayload, loadFormOptions } from "../form-data";

export default async function NewProductPage() {
  return (
    <>
      <PageHeader
        title="New product"
        subtitle="Fill in the master data. Saving stores it in the PIM and pushes it to WooCommerce."
        actions={<Link href="/products" className={buttonClass("secondary")}>Cancel</Link>}
      />
      <ProductForm initial={emptyPayload()} options={await loadFormOptions()} />
    </>
  );
}
