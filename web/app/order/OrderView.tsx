"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ApiError,
  cancelOrder,
  errorMessage,
  getOrder,
  payOrder,
  simulatePayment,
  type Order,
  type PaymentSession,
} from "@/lib/api";
import { onOrderPaid } from "@/lib/cart";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { openCashfreeCheckout } from "@/lib/payments";
import { accountHref } from "@/lib/routes";
import { useApi } from "@/lib/useApi";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { StatusBadge, StatusTimeline } from "@/components/OrderStatus";
import { CenteredMessage, ErrorNote, InfoNote, PageLoading, Spinner } from "@/components/ui/bits";

const POLL_MS = 3000;
const MAX_POLLS = 20; // ~60 s

const PAID_STATES = new Set(["paid", "baking", "out_for_delivery", "delivered"]);

export default function OrderView() {
  const id = useSearchParams().get("id") ?? "";
  const auth = useRequireAuth(id ? `/order/?id=${encodeURIComponent(id)}` : "/account/");
  const order = useApi(auth.status === "signedIn" && id ? `order:${id}` : null, (signal) => getOrder(id, signal));
  const [polls, setPolls] = useState(0);
  const { reload } = order;
  const status = order.data?.status;

  // While unpaid, poll for the payment webhook for about a minute.
  useEffect(() => {
    if (status !== "pending_payment" || polls >= MAX_POLLS) return;
    const t = setTimeout(() => {
      setPolls((p) => p + 1);
      reload();
    }, POLL_MS);
    return () => clearTimeout(t);
  }, [order.data, status, polls, reload]);

  // Once paid, empty the cart this order came from.
  useEffect(() => {
    if (status && PAID_STATES.has(status)) onOrderPaid(id);
  }, [status, id]);

  if (!id) return <CenteredMessage title="Which order?" action={{ href: accountHref(), label: "My orders" }} />;
  if (auth.status !== "signedIn") return <PageLoading />;
  if (order.error && !order.data) {
    const e = order.error;
    return (
      <CenteredMessage
        title={e instanceof ApiError && (e.status === 404 || e.status === 403) ? "We couldn't find that order" : "Something went wrong"}
        action={{ href: accountHref(), label: "My orders" }}
      >
        {e instanceof ApiError && (e.status === 404 || e.status === 403)
          ? "Check that you're signed in with the account you ordered from."
          : errorMessage(e)}
      </CenteredMessage>
    );
  }
  if (!order.data) return <PageLoading />;

  return (
    <OrderDetails
      order={order.data}
      checking={status === "pending_payment" && polls < MAX_POLLS}
      onChanged={() => {
        setPolls(0);
        reload();
      }}
    />
  );
}

function OrderDetails({ order, checking, onChanged }: { order: Order; checking: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState<"pay" | "simulate" | "cancel" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fakePayment, setFakePayment] = useState<PaymentSession | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const pending = order.status === "pending_payment";

  const payNow = async () => {
    setBusy("pay");
    setError(null);
    try {
      const { payment } = await payOrder(order.id);
      if (payment.environment === "fake") {
        setFakePayment(payment);
        setBusy(null);
      } else {
        await openCashfreeCheckout(payment); // navigates away
      }
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  const simulate = async () => {
    setBusy("simulate");
    setError(null);
    try {
      await simulatePayment(order.id);
      setFakePayment(null);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    setBusy("cancel");
    setError(null);
    try {
      await cancelOrder(order.id);
      setConfirmCancel(false);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="container-page py-8 sm:py-12">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">
            Order <span className="normal-case tracking-normal">{order.id}</span>
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-cocoa sm:text-4xl">
            {PAID_STATES.has(order.status) ? "Thank you! Your cake is booked." : pending ? "Waiting for payment" : "Order details"}
          </h1>
          <p className="mt-2 text-cocoa-soft">Placed {formatDateTime(order.createdAt)}</p>
        </div>
        <StatusBadge status={order.status} />
      </div>

      <section className="card mt-8 p-6 sm:p-8" aria-label="Status">
        <StatusTimeline status={order.status} />

        {pending && (
          <div className="mt-6 space-y-4 border-t border-line pt-6">
            {checking ? (
              <Spinner label="Checking payment…" />
            ) : (
              <InfoNote>We haven&rsquo;t received the payment yet. If you&rsquo;ve paid, it can take a minute to show up.</InfoNote>
            )}
            <ErrorNote>{error}</ErrorNote>
            {fakePayment ? (
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className="btn-primary" onClick={simulate} disabled={busy !== null}>
                  {busy === "simulate" ? "Simulating…" : "Simulate payment (test mode)"}
                </button>
                <span className="text-sm text-cocoa-soft">Test mode: no money moves.</span>
              </div>
            ) : confirmCancel ? (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-sugar p-4">
                <p className="text-sm font-medium text-cocoa">Cancel this order and release the delivery slot?</p>
                <button type="button" className="btn-dark btn-sm" onClick={cancel} disabled={busy !== null}>
                  {busy === "cancel" ? "Cancelling…" : "Yes, cancel order"}
                </button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setConfirmCancel(false)} disabled={busy !== null}>
                  Keep it
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-3">
                <button type="button" className="btn-primary" onClick={payNow} disabled={busy !== null}>
                  {busy === "pay" ? "Opening payment…" : `Pay ${formatMoney(order.total)} now`}
                </button>
                <button type="button" className="btn-ghost" onClick={() => setConfirmCancel(true)} disabled={busy !== null}>
                  Cancel order
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <section className="card p-6 sm:p-8" aria-labelledby="items-title">
          <h2 id="items-title" className="font-display text-2xl font-semibold text-cocoa">
            Cakes
          </h2>
          <ul className="mt-3 divide-y divide-line">
            {order.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-4 py-4">
                <div>
                  <p className="font-semibold text-cocoa">{i.cakeName}</p>
                  <p className="text-sm text-cocoa-soft">
                    {i.sizeLabel} · {formatMoney(i.unitPrice)} × {i.quantity}
                  </p>
                  {i.messageOnCake && <p className="text-sm italic text-cocoa-soft">Message: &ldquo;{i.messageOnCake}&rdquo;</p>}
                </div>
                <p className="font-semibold tabular-nums text-cocoa">{formatMoney(i.lineTotal)}</p>
              </li>
            ))}
          </ul>
          <dl className="space-y-1 border-t border-line pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-cocoa-soft">Subtotal</dt>
              <dd>{formatMoney(order.subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-cocoa-soft">Delivery</dt>
              <dd>{order.deliveryFee?.amount ? formatMoney(order.deliveryFee) : "Free"}</dd>
            </div>
            <div className="flex justify-between pt-2 font-display text-2xl font-semibold text-cocoa">
              <dt>Total</dt>
              <dd>{formatMoney(order.total)}</dd>
            </div>
          </dl>
        </section>

        <section className="card p-6 sm:p-8" aria-labelledby="delivery-title">
          <h2 id="delivery-title" className="font-display text-2xl font-semibold text-cocoa">
            Delivery
          </h2>
          <dl className="mt-4 space-y-4 text-sm">
            <div>
              <dt className="font-semibold text-cocoa">When</dt>
              <dd className="text-cocoa-soft">
                {formatDate(order.delivery.date, true)}
                {order.delivery.slotLabel ? `, ${order.delivery.slotLabel}` : ""}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-cocoa">To</dt>
              <dd className="text-cocoa-soft">
                {order.customer.name} · {order.customer.phone}
                <br />
                {order.address.line1}
                {order.address.line2 ? `, ${order.address.line2}` : ""}
                <br />
                {order.address.city} {order.address.pincode}
              </dd>
            </div>
            {order.notes && (
              <div>
                <dt className="font-semibold text-cocoa">Notes</dt>
                <dd className="whitespace-pre-line text-cocoa-soft">{order.notes}</dd>
              </div>
            )}
          </dl>
          <Link href={accountHref()} className="btn-ghost btn-sm mt-6">
            All my orders
          </Link>
        </section>
      </div>
    </div>
  );
}
