"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Button, buttonClass } from "./ui";

function ConfirmSubmit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="danger" disabled={pending} autoFocus={false}>
      {pending ? "Working…" : label}
    </Button>
  );
}

/**
 * A trigger button that opens a native modal <dialog> asking for confirmation, then submits
 * `action` (a server action) with the given hidden fields.
 * - showModal(): top layer, focus trap, Esc to close, page made inert.
 * - closedby="any": light dismiss (click on the backdrop); manual fallback where unsupported.
 */
export function ConfirmButton({
  action,
  fields,
  title,
  message,
  confirmLabel = "Delete",
  children,
  triggerLabel,
  triggerVariant = "danger",
  triggerClassName,
}: {
  action: (form: FormData) => void | Promise<void>;
  fields: Record<string, string>;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  /** Visible trigger content (text and/or icon). */
  children: ReactNode;
  /** Accessible name for icon-only triggers. */
  triggerLabel?: string;
  triggerVariant?: "danger" | "ghost" | "secondary";
  triggerClassName?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  // Light-dismiss fallback for browsers without <dialog closedby> (e.g. Safari).
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;
    const onClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      const inside = r.top <= event.clientY && event.clientY <= r.bottom && r.left <= event.clientX && event.clientX <= r.right;
      if (!inside) dialog.close();
    };
    dialog.addEventListener("click", onClick);
    return () => dialog.removeEventListener("click", onClick);
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label={triggerLabel}
        aria-haspopup="dialog"
        className={buttonClass(triggerVariant, triggerClassName)}
        onClick={() => ref.current?.showModal()}
      >
        {children}
      </button>
      <dialog
        ref={ref}
        className="modal"
        aria-labelledby={titleId}
        aria-describedby={descId}
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <form action={action} className="space-y-4 p-6">
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <h2 id={titleId} className="text-base font-semibold text-fg">
            {title}
          </h2>
          <div id={descId} className="text-sm text-fg-3">
            {message}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" autoFocus onClick={() => ref.current?.close()}>
              Cancel
            </Button>
            <ConfirmSubmit label={confirmLabel} />
          </div>
        </form>
      </dialog>
    </>
  );
}
