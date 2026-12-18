"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiError,
  createOrder,
  errorMessage,
  getSlots,
  simulatePayment,
  type CreateOrderResponse,
  type Slot,
} from "@/lib/api";
import { cartSubtotalPaise, getPreferredDelivery, markCartOrder, onOrderPaid, useCart } from "@/lib/cart";
import { SHOP_CITY } from "@/lib/config";
import { formatDate, formatMoney, formatPaise, todayIST } from "@/lib/format";
import { openCashfreeCheckout } from "@/lib/payments";
import { orderHref } from "@/lib/routes";
import { createPersistentStore, useHydrated } from "@/lib/store";
import { useApi } from "@/lib/useApi";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { CartLine } from "@/components/CartLines";
import { CenteredMessage, ErrorNote, InfoNote, PageHeader, PageLoading, Spinner } from "@/components/ui/bits";

interface Profile {
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  pincode: string;
}

// Remember the last delivery details on this device to make re-ordering quick.
const profileStore = createPersistentStore<Profile | null>("cakeshop.profile", null);

export default function CheckoutView() {
  const auth = useRequireAuth("/checkout/");
  const hydrated = useHydrated();
  const items = useCart();
  const [placed, setPlaced] = useState<CreateOrderResponse | null>(null);

  if (!hydrated || auth.status !== "signedIn") return <PageLoading />;
  if (placed) return <PaymentStep placed={placed} />;
  if (items.length === 0) {
    return (
      <CenteredMessage title="Your cart is empty" action={{ href: "/#menu", label: "Browse the cakes" }}>
        Add a cake to your cart to check out.
      </CenteredMessage>
    );
  }
  return <CheckoutForm onPlaced={setPlaced} email={auth.email} />;
}

function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

function normalisePhone(v: string) {
  let d = v.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
}

function CheckoutForm({ onPlaced, email }: { onPlaced: (r: CreateOrderResponse) => void; email: string | null }) {
  const items = useCart();
  const saved = profileStore.get();
  const preferred = getPreferredDelivery();
  const minDate = todayIST(0);
  const maxDate = todayIST(30);
  const initialDate = preferred?.date && preferred.date >= minDate && preferred.date <= maxDate ? preferred.date : todayIST(1);

  const [form, setForm] = useState<Profile>({
    name: saved?.name ?? "",
    phone: saved?.phone ?? "",
    line1: saved?.line1 ?? "",
    line2: saved?.line2 ?? "",
    city: saved?.city ?? SHOP_CITY,
    pincode: saved?.pincode ?? "",
  });
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(initialDate);
  const [slotId, setSlotId] = useState(preferred?.date === initialDate ? (preferred?.slotId ?? "") : "");
  const [errors, setErrors] = useState<Partial<Record<keyof Profile | "slot", string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const cakeIds = Array.from(new Set(items.map((i) => i.cakeId))).sort();
  const slots = useApi(date ? `slots:${date}:${cakeIds.join(",")}` : null, (signal) => getSlots(date, cakeIds, signal));
  const selected = slots.data?.slots.find((s) => s.id === slotId && s.available);

  const set = (k: keyof Profile) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors((er) => ({ ...er, [k]: undefined }));
  };

  const validate = () => {
    const e: typeof errors = {};
    if (!form.name.trim()) e.name = "Please enter the name for the delivery.";
    if (normalisePhone(form.phone).length !== 10) e.phone = "Enter a 10-digit mobile number.";
    if (!form.line1.trim()) e.line1 = "Please enter the house / flat and street.";
    if (!form.city.trim()) e.city = "Please enter the city.";
    if (!/^\d{6}$/.test(form.pincode.trim())) e.pincode = "Enter a 6-digit pincode.";
    if (!selected) e.slot = "Choose an available delivery slot.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setSubmitError(null);
    if (!validate()) {
      const first = document.querySelector<HTMLElement>("[aria-invalid=true], #slot-error");
      first?.focus();
      return;
    }
    setSubmitting(true);
    const phone = normalisePhone(form.phone);
    try {
      const res = await createOrder({
        items: items.map((i) => ({
          cakeId: i.cakeId,
          sizeId: i.sizeId,
          quantity: i.quantity,
          ...(i.messageOnCake ? { messageOnCake: i.messageOnCake } : {}),
        })),
        delivery: { date, slotId },
        customer: { name: form.name.trim(), phone },
        address: {
          line1: form.line1.trim(),
          line2: form.line2.trim(),
          city: form.city.trim(),
          pincode: form.pincode.trim(),
        },
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      profileStore.set({ ...form, phone });
      markCartOrder(res.order.id);
      onPlaced(res);
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (err instanceof ApiError && (err.status === 409 || err.code === "unavailable" || err.code === "conflict")) {
        slots.reload();
      }
      setSubmitError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Checkout" title="Where and when?">
        Signed in as <strong className="text-cocoa">{email}</strong>
      </PageHeader>
      <form noValidate onSubmit={submit} className="container-page grid gap-8 py-8 lg:grid-cols-[1fr_380px] lg:py-12">
        <div className="space-y-8">
          {/* Delivery date + slot */}
          <section className="card p-6 sm:p-7" aria-labelledby="when-title">
            <h2 id="when-title" className="font-display text-2xl font-semibold text-cocoa">
              Delivery day &amp; time
            </h2>
            <div className="mt-5 max-w-xs">
              <label htmlFor="date" className="label">
                Date
              </label>
              <input
                id="date"
                type="date"
                className="input"
                min={minDate}
                max={maxDate}
                value={date}
                required
                onChange={(e) => {
                  setDate(e.target.value);
                  setSlotId("");
                }}
              />
              <p className="mt-1 text-xs text-cocoa-soft">You can order up to 30 days ahead.</p>
            </div>

            <fieldset className="mt-6" aria-describedby={errors.slot ? "slot-error" : undefined}>
              <legend className="label">Time slot{date ? ` on ${formatDate(date)}` : ""}</legend>
              <SlotPicker
                loading={slots.loading}
                error={slots.error}
                blocked={slots.data?.blocked}
                slots={slots.data?.slots}
                value={slotId}
                onChange={(id) => {
                  setSlotId(id);
                  setErrors((er) => ({ ...er, slot: undefined }));
                }}
                onRetry={slots.reload}
                onNextDay={
                  date < maxDate
                    ? () => {
                        setDate(addDays(date, 1));
                        setSlotId("");
                      }
                    : undefined
                }
              />
              {errors.slot && (
                <p id="slot-error" tabIndex={-1} className="mt-2 text-sm font-medium text-red-700">
                  {errors.slot}
                </p>
              )}
            </fieldset>
          </section>

          {/* Contact + address */}
          <section className="card p-6 sm:p-7" aria-labelledby="who-title">
            <h2 id="who-title" className="font-display text-2xl font-semibold text-cocoa">
              Delivery details
            </h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <Field id="name" label="Name" error={errors.name}>
                <input id="name" className="input" autoComplete="name" value={form.name} onChange={set("name")} aria-invalid={!!errors.name} aria-describedby={errors.name ? "name-err" : undefined} />
              </Field>
              <Field id="phone" label="Mobile number" error={errors.phone} hint="10 digits, for the delivery person">
                <input id="phone" className="input" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="98765 43210" value={form.phone} onChange={set("phone")} aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "phone-err" : "phone-hint"} />
              </Field>
              <Field id="line1" label="House / flat, street" error={errors.line1} className="sm:col-span-2">
                <input id="line1" className="input" autoComplete="address-line1" placeholder="12, 4th Cross" value={form.line1} onChange={set("line1")} aria-invalid={!!errors.line1} aria-describedby={errors.line1 ? "line1-err" : undefined} />
              </Field>
              <Field id="line2" label="Area / landmark (optional)" className="sm:col-span-2">
                <input id="line2" className="input" autoComplete="address-line2" placeholder="Indiranagar" value={form.line2} onChange={set("line2")} />
              </Field>
              <Field id="city" label="City" error={errors.city}>
                <input id="city" className="input" autoComplete="address-level2" value={form.city} onChange={set("city")} aria-invalid={!!errors.city} aria-describedby={errors.city ? "city-err" : undefined} />
              </Field>
              <Field id="pincode" label="Pincode" error={errors.pincode}>
                <input id="pincode" className="input" inputMode="numeric" maxLength={6} autoComplete="postal-code" placeholder="560038" value={form.pincode} onChange={set("pincode")} aria-invalid={!!errors.pincode} aria-describedby={errors.pincode ? "pincode-err" : undefined} />
              </Field>
              <div className="sm:col-span-2">
                <label htmlFor="notes" className="label">
                  Notes for the baker or delivery <span className="font-normal text-cocoa-soft">(optional)</span>
                </label>
                <textarea id="notes" rows={3} className="input" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ring the bell twice" />
              </div>
            </div>
          </section>
        </div>

        <aside className="card h-fit p-6 lg:sticky lg:top-24" aria-label="Order summary">
          <h2 className="font-display text-xl font-semibold text-cocoa">Your order</h2>
          <ul className="divide-y divide-line">
            {items.map((i) => (
              <CartLine key={i.key} item={i} editable={false} />
            ))}
          </ul>
          <div className="mt-2 flex items-baseline justify-between border-t border-line pt-4">
            <span className="text-cocoa-soft">Subtotal</span>
            <span className="font-display text-2xl font-semibold text-cocoa">{formatPaise(cartSubtotalPaise(items))}</span>
          </div>
          {selected && (
            <p className="mt-3 rounded-xl bg-sugar px-3 py-2 text-sm text-cocoa">
              Delivery {formatDate(date)}, {selected.label}
            </p>
          )}
          <p className="mt-3 text-xs text-cocoa-soft">The bakery confirms the final price (and any delivery fee) when the order is placed.</p>
          <ErrorNote className="mt-4">{submitError}</ErrorNote>
          <button type="submit" className="btn-primary mt-5 w-full py-3.5 text-base" disabled={submitting}>
            {submitting ? "Placing order…" : "Place order & pay"}
          </button>
          <Link href="/cart/" className="mt-3 block text-center text-sm font-medium text-cocoa-soft hover:text-cocoa">
            Edit cart
          </Link>
        </aside>
      </form>
    </>
  );
}

function Field({
  id,
  label,
  error,
  hint,
  className = "",
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-err`} className="mt-1.5 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-cocoa-soft">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const REASON: Record<string, string> = {
  full: "Full",
  too_soon: "Too soon",
  blocked: "Closed",
  past: "Past",
};

function SlotPicker({
  loading,
  error,
  blocked,
  slots,
  value,
  onChange,
  onRetry,
  onNextDay,
}: {
  onNextDay?: () => void;
  loading: boolean;
  error: unknown;
  blocked?: boolean;
  slots?: Slot[];
  value: string;
  onChange: (id: string) => void;
  onRetry: () => void;
}) {
  if (loading) return <Spinner label="Checking slots" />;
  if (error)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <ErrorNote>{errorMessage(error)}</ErrorNote>
        <button type="button" className="btn-ghost btn-sm" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  if (!slots) return null;
  const nextDay = onNextDay && (
    <button type="button" className="btn-ghost btn-sm mt-3" onClick={onNextDay}>
      Try the next day →
    </button>
  );
  if (blocked)
    return (
      <>
        <InfoNote>We&rsquo;re closed on this day. Please pick another date.</InfoNote>
        {nextDay}
      </>
    );
  if (slots.length === 0)
    return (
      <>
        <InfoNote>No delivery slots on this day. Please pick another date.</InfoNote>
        {nextDay}
      </>
    );
  const anyOpen = slots.some((s) => s.available);
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {slots.map((s) => (
          <label
            key={s.id}
            className={`relative flex flex-col rounded-2xl border-2 px-4 py-3 transition ${
              s.available
                ? "cursor-pointer border-line bg-white hover:border-cocoa/30 has-[:checked]:border-raspberry has-[:checked]:bg-rose/30 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-raspberry/40"
                : "cursor-not-allowed border-dashed border-line bg-sugar/60 text-cocoa-soft"
            }`}
          >
            <input
              type="radio"
              name="slot"
              value={s.id}
              className="sr-only"
              checked={value === s.id}
              disabled={!s.available}
              onChange={() => onChange(s.id)}
            />
            <span className={`text-sm font-semibold ${s.available ? "text-cocoa" : "line-through decoration-cocoa-soft/50"}`}>{s.label}</span>
            <span className={`text-xs ${s.available ? (s.remaining <= 1 ? "font-semibold text-raspberry" : "text-pistachio-deep") : ""}`}>
              {s.available ? (s.remaining <= 1 ? "Last one left" : `${s.remaining} left`) : (REASON[s.reason] ?? "Unavailable")}
            </span>
          </label>
        ))}
      </div>
      {!anyOpen && (
        <InfoNote className="mt-3">
          {slots.every((s) => s.reason === "too_soon" || s.reason === "past")
            ? "These cakes need more notice. Please pick a later date."
            : "Every slot on this day is taken. Please pick another date."}
        </InfoNote>
      )}
      {!anyOpen && nextDay}
      {slots.some((s) => s.reason === "too_soon") && anyOpen && (
        <p className="mt-2 text-xs text-cocoa-soft">&ldquo;Too soon&rdquo; slots are inside the baking time your cakes need.</p>
      )}
    </>
  );
}

function PaymentStep({ placed }: { placed: CreateOrderResponse }) {
  const router = useRouter();
  const { order, payment } = placed;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isFake = payment.environment === "fake";

  const pay = async () => {
    setBusy(true);
    setError(null);
    try {
      if (isFake) {
        await simulatePayment(order.id);
        onOrderPaid(order.id);
        router.push(orderHref(order.id));
      } else {
        await openCashfreeCheckout(payment); // navigates away to Cashfree
      }
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Almost there" title="Pay to confirm your order">
        Order <strong className="text-cocoa">{order.id}</strong> is reserved for {formatDate(order.delivery.date)}
        {order.delivery.slotLabel ? `, ${order.delivery.slotLabel}` : ""}.
      </PageHeader>
      <div className="container-page max-w-2xl py-10">
        <div className="card p-6 sm:p-8">
          <ul className="divide-y divide-line">
            {order.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-4 py-3 text-sm">
                <span>
                  <span className="font-semibold text-cocoa">{i.cakeName}</span> · {i.sizeLabel} × {i.quantity}
                  {i.messageOnCake && <span className="block italic text-cocoa-soft">&ldquo;{i.messageOnCake}&rdquo;</span>}
                </span>
                <span className="font-semibold tabular-nums">{formatMoney(i.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-2 space-y-1 border-t border-line pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-cocoa-soft">Subtotal</dt>
              <dd>{formatMoney(order.subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-cocoa-soft">Delivery</dt>
              <dd>{order.deliveryFee.amount ? formatMoney(order.deliveryFee) : "Free"}</dd>
            </div>
            <div className="flex justify-between pt-2 font-display text-2xl font-semibold text-cocoa">
              <dt>Total</dt>
              <dd>{formatMoney(order.total)}</dd>
            </div>
          </dl>

          {isFake && (
            <InfoNote className="mt-6">
              <strong>Test mode:</strong> payments are simulated on this server (PAYMENTS_MODE=fake). No money moves.
            </InfoNote>
          )}
          {payment.environment === "sandbox" && (
            <InfoNote className="mt-6">Cashfree sandbox: use Cashfree&rsquo;s test UPI or card details.</InfoNote>
          )}
          <ErrorNote className="mt-4">{error}</ErrorNote>
          <button type="button" onClick={pay} disabled={busy} className="btn-primary mt-6 w-full py-4 text-base">
            {busy ? "Opening payment…" : isFake ? "Simulate payment (test mode)" : `Pay ${formatMoney(order.total)} securely`}
          </button>
          <Link href={orderHref(order.id)} className="mt-3 block text-center text-sm font-medium text-cocoa-soft hover:text-cocoa">
            Pay later — view this order
          </Link>
        </div>
      </div>
    </>
  );
}
