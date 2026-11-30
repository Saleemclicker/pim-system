import { ArrowLeftRight, Boxes, FileSpreadsheet, FolderTree, LayoutDashboard, LogOut, Package, SlidersHorizontal, Tags } from "lucide-react";
import { logoutAction } from "../login/actions";
import { NavLink } from "./nav-link";
import { wooStoreUrl } from "@/lib/server";

export const dynamic = "force-dynamic";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-slate-900 px-3 py-5">
        <div className="mb-8 flex items-center gap-2.5 px-3">
          <div className="flex size-8 items-center justify-center rounded-lg bg-brand-500 text-white">
            <Boxes className="size-4" />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-white">PIM Console</p>
            <p className="text-xs text-slate-400">→ WooCommerce</p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
          <NavLink href="/" icon={<LayoutDashboard />}>Dashboard</NavLink>
          <NavLink href="/products" icon={<Package />}>Products</NavLink>
          <NavLink href="/categories" icon={<FolderTree />}>Categories</NavLink>
          <NavLink href="/attributes" icon={<Tags />}>Attributes</NavLink>
          <NavLink href="/custom-fields" icon={<SlidersHorizontal />}>Custom fields</NavLink>
          <NavLink href="/sync" icon={<ArrowLeftRight />}>Sync</NavLink>
          <NavLink href="/import-export" icon={<FileSpreadsheet />}>Import / Export</NavLink>
        </nav>
        <div className="space-y-2 border-t border-white/10 px-3 pt-4">
          <a href={wooStoreUrl()} target="_blank" rel="noreferrer" className="block truncate text-xs text-slate-400 hover:text-white">
            Store: {wooStoreUrl().replace(/^https?:\/\//, "")}
          </a>
          <form action={logoutAction}>
            <button type="submit" className="flex items-center gap-2 text-sm text-slate-300 hover:text-white">
              <LogOut className="size-4" /> Sign out
            </button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-8 py-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
