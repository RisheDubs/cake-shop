import type { Metadata, Viewport } from "next";
import { DM_Sans, Fraunces } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/sections/Footer";
import ChatWidget from "@/components/ChatWidget";
import Toaster from "@/components/Toaster";
import { SHOP_CITY, SHOP_NAME } from "@/lib/config";

// Fonts are tokens too: --font-heading / --font-body feed `font-display` / `font-sans` in globals.css.
const heading = Fraunces({ variable: "--font-heading", subsets: ["latin"], display: "swap", axes: ["SOFT", "opsz"] });
const body = DM_Sans({ variable: "--font-body", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: `${SHOP_NAME} · Cakes baked to order in ${SHOP_CITY}`, template: `%s · ${SHOP_NAME}` },
  description: `Order fresh, made-to-order cakes for delivery across ${SHOP_CITY}. Eggless options, clear allergen info and two-hour delivery slots.`,
};

export const viewport: Viewport = {
  themeColor: "#fbf6ee",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" className={`${heading.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Header />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
        <Footer />
        <Toaster />
        <ChatWidget />
      </body>
    </html>
  );
}
