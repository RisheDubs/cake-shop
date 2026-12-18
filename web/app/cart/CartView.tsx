"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { cartSubtotalPaise, useCart } from "@/lib/cart";
import { formatPaise } from "@/lib/format";
import { useHydrated } from "@/lib/store";
import { CartLine } from "@/components/CartLines";
import { CenteredMessage, PageHeader, PageLoading } from "@/components/ui/bits";

export default function CartView() {
  const items = useCart();
  const hydrated = useHydrated();
  const [problems, setProblems] = useState<Record<string, string | null>>({});
  const onProblem = useCallback((key: string, p: string | null) => {
    setProblems((prev) => (prev[key] === p ? prev : { ...prev, [key]: p }));
  }, []);

  if (!hydrated) return <PageLoading />;
  if (items.length === 0) {
    return (
      <CenteredMessage title="Your cart is empty" action={{ href: "/#menu", label: "Browse the cakes" }}>
        Find something lovely on the menu, or ask the baker for a suggestion.
      </CenteredMessage>
    );
  }

  const blocked = items.some((i) => problems[i.key]);

  return (
    <>
      <PageHeader eyebrow="Your cart" title="Ready when you are" />
      <div className="container-page grid gap-8 py-8 lg:grid-cols-[1fr_360px] lg:py-12">
        <ul className="card divide-y divide-line px-5 sm:px-6">
          {items.map((i) => (
            <CartLine key={i.key} item={i} onProblem={onProblem} />
          ))}
        </ul>
        <aside className="card h-fit p-6 lg:sticky lg:top-24" aria-label="Summary">
          <div className="flex items-baseline justify-between">
            <span className="text-cocoa-soft">Subtotal</span>
            <span className="font-display text-2xl font-semibold text-cocoa">{formatPaise(cartSubtotalPaise(items))}</span>
          </div>
          <p className="mt-2 text-sm text-cocoa-soft">Prices are confirmed by the bakery when you place the order. Delivery fee, if any, is shown at checkout.</p>
          {blocked && <p className="mt-3 text-sm font-medium text-warn">Please remove the items marked above to continue.</p>}
          {blocked ? (
            <span className="btn-primary mt-6 w-full opacity-50" aria-disabled="true">
              Checkout
            </span>
          ) : (
            <Link href="/checkout/" className="btn-primary mt-6 w-full py-3.5 text-base">
              Checkout
            </Link>
          )}
          <Link href="/#menu" className="mt-3 block text-center text-sm font-medium text-cocoa-soft hover:text-cocoa">
            Keep browsing
          </Link>
        </aside>
      </div>
    </>
  );
}
