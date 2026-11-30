"use client";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui";
import { deleteProductAction } from "./actions";

export function DeleteProductButton({ id }: { id: string }) {
  return (
    <form
      action={deleteProductAction}
      onSubmit={(e) => {
        if (!window.confirm("Delete this product? It will be moved to the WooCommerce trash.")) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="danger">
        <Trash2 className="size-4" /> Delete product
      </Button>
    </form>
  );
}
