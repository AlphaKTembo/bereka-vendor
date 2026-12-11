import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { MerchantPortal } from "@/components/merchant-portal";
import "./globals.css";

// One clean, friendly sans for the whole portal; it has tabular figures for prices and timers.
const sans = Plus_Jakarta_Sans({ variable: "--font-ui", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Bereka Vendor Portal",
  description: "Orders, menu and team management for Bereka restaurants",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// Runs before first paint so the saved theme and sidebar width never flash.
const themeScript = `document.documentElement.dataset.rail="open";try{var t=localStorage.getItem("bereka-theme");if(!t){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t;if(localStorage.getItem("bereka-rail")==="closed")document.documentElement.dataset.rail="closed"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${sans.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        <MerchantPortal>{children}</MerchantPortal>
      </body>
    </html>
  );
}
