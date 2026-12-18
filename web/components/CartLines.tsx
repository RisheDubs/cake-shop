"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ApiError, errorMessage, getQuote } from "@/lib/api";
import { MAX_QTY, removeFromCart, setQuantity, setUnitPrice, type CartItem } from "@/lib/cart";
import { formatPaise } from "@/lib/format";
import { cakeHref } from "@/lib/routes";
import { useApi } from "@/lib/useApi";
import CakeImage from "./CakeImage";

/** One cart line. Re-prices itself with GET /v1/cakes/{id}/quote (display only). */
export function CartLine({
  item,
  editable = true,
  onProblem,
}: {
  item: CartItem;
  editable?: boolean;
  onProblem?: (key: string, problem: string | null) => void;
}) {
  const quote = useApi(`q:${item.cakeId}:${item.sizeId}:${item.quantity}`, (signal) =>
    getQuote(item.cakeId, item.sizeId, item.quantity, signal),
  );

  useEffect(() => {
    if (quote.data) setUnitPrice(item.key, Math.round(quote.data.total.amount / Math.max(1, quote.data.quantity)));
  }, [quote.data, item.key]);

  const problem =
    quote.error instanceof ApiError && quote.error.code !== "network" ? errorMessage(quote.error) : null;
  useEffect(() => {
    onProblem?.(item.key, problem);
  }, [problem, item.key, onProblem]);

  const lineTotal = quote.data ? quote.data.total.amount : item.unitPricePaise * item.quantity;

  return (
    <li className="flex gap-4 py-5">
      <Link href={cakeHref(item.cakeId)} className="shrink-0" tabIndex={-1} aria-hidden="true">
        <CakeImage id={item.cakeId} name={item.cakeName} imageUrl={item.imageUrl} className="h-24 w-24 rounded-2xl sm:h-28 sm:w-28" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={cakeHref(item.cakeId)} className="font-display text-lg font-semibold text-cocoa hover:underline">
              {item.cakeName}
            </Link>
            <p className="text-sm text-cocoa-soft">{item.sizeLabel}</p>
            {item.messageOnCake && <p className="truncate text-sm italic text-cocoa-soft">&ldquo;{item.messageOnCake}&rdquo;</p>}
          </div>
          <p className="shrink-0 font-semibold tabular-nums text-cocoa" aria-live="polite">
            {formatPaise(lineTotal)}
          </p>
        </div>
        {problem && <p className="text-sm font-medium text-warn">{problem}</p>}
        {editable ? (
          <div className="mt-auto flex items-center justify-between gap-3 pt-2">
            <div className="inline-flex items-center rounded-full border border-line bg-white" role="group" aria-label={`Quantity of ${item.cakeName}`}>
              <button type="button" className="h-9 w-9 rounded-full font-semibold hover:bg-sugar disabled:opacity-40" disabled={item.quantity <= 1} onClick={() => setQuantity(item.key, item.quantity - 1)} aria-label="Decrease quantity">
                −
              </button>
              <span className="w-8 text-center text-sm font-semibold tabular-nums" aria-live="polite">
                {item.quantity}
              </span>
              <button type="button" className="h-9 w-9 rounded-full font-semibold hover:bg-sugar disabled:opacity-40" disabled={item.quantity >= MAX_QTY} onClick={() => setQuantity(item.key, item.quantity + 1)} aria-label="Increase quantity">
                +
              </button>
            </div>
            <button type="button" onClick={() => removeFromCart(item.key)} className="text-sm font-medium text-cocoa-soft underline-offset-4 hover:text-raspberry hover:underline">
              Remove
            </button>
          </div>
        ) : (
          <p className="text-sm text-cocoa-soft">Qty {item.quantity}</p>
        )}
      </div>
    </li>
  );
}
