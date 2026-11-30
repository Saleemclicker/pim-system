import { Boxes } from "lucide-react";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-brand-soft via-surface to-info-soft p-6">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-8 shadow-lg">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Boxes className="size-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">PIM Console</h1>
            <p className="text-sm text-fg-muted">Product data for WooCommerce</p>
          </div>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
