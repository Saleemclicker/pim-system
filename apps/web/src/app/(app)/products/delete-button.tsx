"use client";
import { Trash2 } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { deleteProductAction } from "./actions";

export function DeleteProductButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      action={deleteProductAction}
      fields={{ id }}
      title={`Delete “${name}”?`}
      message="It is removed from the PIM and moved to the WooCommerce trash, where it can still be restored."
      confirmLabel="Delete product"
    >
      <Trash2 className="size-4" aria-hidden /> Delete product
    </ConfirmButton>
  );
}
