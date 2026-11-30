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
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1e1f" },
  ],
};

// Runs before first paint: saved choice, else the OS preference. Avoids a flash of the wrong theme.
const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        {children}
        <UserInvalidAria />
      </body>
    </html>
  );
}
