import type { Metadata, Viewport } from "next";
import { UserInvalidAria } from "@/components/user-invalid-aria";
import "./globals.css";

export const metadata: Metadata = {
  title: "PIM · WooCommerce",
  description: "Product Information Management integrated with WooCommerce",
};

// Emits <meta name="color-scheme" content="light dark"> so the first paint already uses the
// right canvas colour (no white flash in dark mode), plus a matching browser theme colour.
export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f7fb" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1020" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        {children}
        <UserInvalidAria />
      </body>
    </html>
  );
}
