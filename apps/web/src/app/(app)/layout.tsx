import { ArrowLeftRight, Boxes, FileSpreadsheet, FolderTree, LayoutDashboard, LogOut, Menu, Package, SlidersHorizontal, Tags } from "lucide-react";
import { logoutAction } from "../login/actions";
import { NavLink } from "./nav-link";
import { ThemeToggle } from "@/components/theme-toggle";
import { wooStoreUrl } from "@/lib/server";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/", label: "Dashboard", icon: <LayoutDashboard /> },
  { href: "/products", label: "Products", icon: <Package /> },
  { href: "/categories", label: "Categories", icon: <FolderTree /> },
  { href: "/attributes", label: "Attributes", icon: <Tags /> },
  { href: "/custom-fields", label: "Custom fields", icon: <SlidersHorizontal /> },
  { href: "/sync", label: "Sync", icon: <ArrowLeftRight /> },
  { href: "/import-export", label: "Import / Export", icon: <FileSpreadsheet /> },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex size-8 items-center justify-center rounded-lg bg-accent text-side" aria-hidden>
        <Boxes className="size-4" />
      </div>
      <div className="leading-tight">
        <p className="text-sm font-semibold text-white">PIM Console</p>
        <p className="text-xs text-white/70">→ WooCommerce</p>
      </div>
    </div>
  );
}

function SignOut() {
  return (
    <form action={logoutAction}>
      <button type="submit" className="flex items-center gap-2 rounded-md text-sm text-white/80 hover:text-white">
        <LogOut className="size-4" aria-hidden /> Sign out
      </button>
    </form>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const store = wooStoreUrl();
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      {/* Desktop: sticky sidebar (dark in both colour schemes). */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-white/10 bg-side px-3 py-5 md:flex">
        <div className="mb-8 px-3">
          <Brand />
        </div>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.href} href={n.href} icon={n.icon}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-2 border-t border-white/10 px-3 pt-4">
          <a href={store} target="_blank" rel="noreferrer" className="block truncate text-xs text-white/70 hover:text-white">
            Store: {store.replace(/^https?:\/\//, "")}
          </a>
          <ThemeToggle className="text-white/80 hover:text-white" />
          <SignOut />
        </div>
      </aside>

      {/* Phones/tablets: top bar with a native disclosure menu (keyboard + screen-reader friendly, no JS). */}
      <header className="sticky top-0 z-20 bg-side px-4 py-3 md:hidden">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between rounded-md [&::-webkit-details-marker]:hidden">
            <Brand />
            <span className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-white/90 group-open:bg-white/10">
              <Menu className="size-4" aria-hidden /> Menu
            </span>
          </summary>
          <nav className="mt-3 flex flex-col gap-1 border-t border-white/10 pt-3" aria-label="Main mobile">
            {NAV.map((n) => (
              <NavLink key={n.href} href={n.href} icon={n.icon}>
                {n.label}
              </NavLink>
            ))}
            <div className="mt-2 space-y-2 px-3">
              <ThemeToggle className="text-white/80 hover:text-white" />
              <SignOut />
            </div>
          </nav>
        </details>
      </header>

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
