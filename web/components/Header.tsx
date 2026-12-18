"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "./Logo";
import { cartCount, useCart } from "@/lib/cart";
import { useAuth } from "@/lib/auth";
import { accountHref } from "@/lib/routes";

export default function Header() {
  const items = useCart();
  const count = cartCount(items);
  const auth = useAuth();
  const path = usePathname();

  const nav = [
    { href: "/#menu", label: "Menu" },
    { href: "/#how-it-works", label: "How it works" },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-cream/85 backdrop-blur-md">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:rounded-full focus:bg-cocoa focus:px-4 focus:py-2 focus:text-cream">
        Skip to content
      </a>
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Link href="/" aria-label="Home">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="hidden rounded-full px-3 py-2 text-sm font-medium text-cocoa-soft hover:text-cocoa md:inline-block">
              {n.label}
            </Link>
          ))}
          <Link
            href={accountHref()}
            aria-current={path?.startsWith("/account") ? "page" : undefined}
            className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-cocoa hover:bg-sugar"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" strokeLinecap="round" />
            </svg>
            <span className="hidden sm:inline">{auth.status === "signedIn" ? "Account" : "Sign in"}</span>
            <span className="sr-only sm:hidden">{auth.status === "signedIn" ? "Account" : "Sign in"}</span>
          </Link>
          <Link
            href="/cart/"
            className="relative inline-flex items-center gap-2 rounded-full bg-cocoa px-4 py-2 text-sm font-semibold text-cream hover:bg-black"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M5 8h14l-1.2 11.1a2 2 0 0 1-2 1.9H8.2a2 2 0 0 1-2-1.9L5 8Z" strokeLinejoin="round" />
              <path d="M9 8V6a3 3 0 0 1 6 0v2" strokeLinecap="round" />
            </svg>
            <span>Cart</span>
            <span
              className={`min-w-6 rounded-full px-1.5 text-center text-xs font-bold leading-6 ${count ? "bg-raspberry text-white" : "bg-cream/15 text-cream"}`}
              aria-label={`${count} item${count === 1 ? "" : "s"} in cart`}
            >
              {count}
            </span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
