import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PIM · WooCommerce",
  description: "Product Information Management integrated with WooCommerce",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
