"use client";
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavLink({ href, children, icon }: { href: string; children: string; icon: ReactNode }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path.startsWith(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={clsx(
        "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition",
        active ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white",
      )}
    >
      <span className={clsx("size-4 [&>svg]:size-4", active ? "text-accent" : "opacity-80")} aria-hidden>{icon}</span>
      {children}
    </Link>
  );
}
