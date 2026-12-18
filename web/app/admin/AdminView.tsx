"use client";

// Owner dashboard: orders for a day, delivery slots, and the menu (availability, prices, photos).
// Functional on purpose. Every call goes to /v1/admin/* with the owner's token.

import Link from "next/link";
import { useState } from "react";
import {
  adminGetSlots,
  adminImageUploadUrl,
  adminListCakes,
  adminListOrders,
  adminSaveCake,
  adminSetOrderStatus,
  adminUpdateSlots,
  errorMessage,
  getMe,
  ORDER_STATUSES,
  uploadToSignedUrl,
  type Cake,
  type Order,
  type OrderStatus,
} from "@/lib/api";
import { formatDate, formatMoney, paiseToRupeesInput, rupeesToPaise, todayIST } from "@/lib/format";
import { showToast } from "@/lib/toast";
import { useApi } from "@/lib/useApi";
import { useRequireAuth } from "@/lib/useRequireAuth";
import CakeImage from "@/components/CakeImage";
import { STATUS_LABEL, StatusBadge } from "@/components/OrderStatus";
import { CenteredMessage, ErrorNote, PageLoading, Spinner } from "@/components/ui/bits";

type Tab = "orders" | "slots" | "cakes";

export default function AdminView() {
  const auth = useRequireAuth("/admin/");
  const me = useApi(auth.status === "signedIn" ? "me" : null, (signal) => getMe(signal));
  const [tab, setTab] = useState<Tab>("orders");
  const [date, setDate] = useState(() => todayIST(0));

  if (auth.status !== "signedIn" || me.loading) return <PageLoading />;
  if (me.error) return <CenteredMessage title="Couldn't check your account">{errorMessage(me.error)}</CenteredMessage>;
  if (!me.data?.isAdmin) {
    return (
      <CenteredMessage title="Owners only" action={{ href: "/", label: "Back to the shop" }}>
        This page is for the shop owner. You&rsquo;re signed in as {me.data?.email}.
      </CenteredMessage>
    );
  }

  return (
    <div className="container-page py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Owner dashboard</p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-cocoa">Shop admin</h1>
        </div>
        <Link href="/" className="text-sm font-medium text-cocoa-soft hover:text-cocoa">
          View the shop →
        </Link>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-line pb-4" role="group" aria-label="Sections">
        {(
          [
            ["orders", "Orders"],
            ["slots", "Delivery slots"],
            ["cakes", "Cakes & prices"],
          ] as const
        ).map(([t, label]) => (
          <button key={t} type="button" className="chip" aria-pressed={tab === t} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
        {tab !== "cakes" && (
          <div className="ml-auto flex items-center gap-2">
            <label htmlFor="admin-date" className="text-sm font-semibold">
              Date
            </label>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setDate(todayIST(0))}>
              Today
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setDate(todayIST(1))}>
              Tomorrow
            </button>
            <input id="admin-date" type="date" className="input w-auto py-2" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </div>
        )}
      </div>

      <div className="mt-6">
        {tab === "orders" && <OrdersTab date={date} />}
        {tab === "slots" && <SlotsTab date={date} />}
        {tab === "cakes" && <CakesTab />}
      </div>
    </div>
  );
}

// ---------------- Orders ----------------

function OrdersTab({ date }: { date: string }) {
  const orders = useApi(`admin-orders:${date}`, (signal) => adminListOrders(date, signal));
  if (orders.error) return <ErrorNote>{errorMessage(orders.error)}</ErrorNote>;
  if (!orders.data) return <Spinner label="Loading orders" />;

  const list = [...orders.data].sort((a, b) => (a.delivery.slotId || "").localeCompare(b.delivery.slotId || ""));
  const live = list.filter((o) => o.status !== "cancelled" && o.status !== "refunded" && o.status !== "pending_payment");

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="font-display text-2xl font-semibold">{formatDate(date, true)}</h2>
        <span className="rounded-full bg-sugar px-3 py-1 text-sm">
          {live.length} to bake · {list.length} total
        </span>
        <button type="button" className="btn-ghost btn-sm" onClick={orders.reload}>
          Refresh
        </button>
      </div>
      {list.length === 0 ? (
        <p className="card p-8 text-center text-cocoa-soft">No orders for this day.</p>
      ) : (
        <ul className="space-y-3">
          {list.map((o) => (
            <AdminOrderRow key={`${o.id}:${o.status}`} order={o} onChanged={orders.reload} />
          ))}
        </ul>
      )}
    </div>
  );
}

function AdminOrderRow({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (next: OrderStatus) => {
    const prev = status;
    setStatus(next);
    setBusy(true);
    setError(null);
    try {
      await adminSetOrderStatus(order.id, next);
      onChanged();
    } catch (err) {
      setStatus(prev);
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="card grid gap-4 p-5 md:grid-cols-[150px_1fr_1fr_200px]">
      <div>
        <p className="font-display text-lg font-semibold">{order.delivery.slotLabel || order.delivery.slotId}</p>
        <p className="text-xs text-cocoa-soft">{order.id}</p>
        <div className="mt-2">
          <StatusBadge status={order.status} />
        </div>
      </div>
      <div className="text-sm">
        <ul className="space-y-1">
          {order.items.map((i, n) => (
            <li key={n}>
              <strong>
                {i.quantity} × {i.cakeName}
              </strong>{" "}
              ({i.sizeLabel})
              {i.messageOnCake && <span className="block italic text-raspberry-dark">Write: &ldquo;{i.messageOnCake}&rdquo;</span>}
            </li>
          ))}
        </ul>
        <p className="mt-2 font-semibold">{formatMoney(order.total)}</p>
      </div>
      <div className="text-sm text-cocoa">
        <p className="font-semibold">{order.customer.name}</p>
        <p>
          <a className="underline underline-offset-2" href={`tel:+91${order.customer.phone}`}>
            {order.customer.phone}
          </a>
          {order.customer.email ? ` · ${order.customer.email}` : ""}
        </p>
        <p className="text-cocoa-soft">
          {order.address.line1}
          {order.address.line2 ? `, ${order.address.line2}` : ""}, {order.address.city} {order.address.pincode}
        </p>
        {order.notes && <p className="mt-1 rounded-lg bg-butter/60 px-2 py-1">Note: {order.notes}</p>}
      </div>
      <div>
        <label htmlFor={`st-${order.id}`} className="label">
          Status
        </label>
        <select id={`st-${order.id}`} className="input py-2" value={status} disabled={busy} onChange={(e) => void change(e.target.value as OrderStatus)}>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        {busy && <Spinner label="Saving" />}
        <ErrorNote className="mt-2">{error}</ErrorNote>
      </div>
    </li>
  );
}

// ---------------- Slots ----------------

function SlotsTab({ date }: { date: string }) {
  const slots = useApi(`admin-slots:${date}`, (signal) => adminGetSlots(date, signal));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capacityInput, setCapacityInput] = useState<{ date: string; value: string } | null>(null);

  if (slots.error) return <ErrorNote>{errorMessage(slots.error)}</ErrorNote>;
  if (!slots.data) return <Spinner label="Loading slots" />;
  const day = slots.data;
  const defaultCapacity = day.capacity ?? Math.max(0, ...day.slots.map((s) => s.capacity ?? 0));
  const capValue = capacityInput?.date === date ? capacityInput.value : String(defaultCapacity || "");

  const update = async (body: { blocked: boolean } | { capacity: number }) => {
    setBusy(true);
    setError(null);
    try {
      await adminUpdateSlots(date, body);
      setCapacityInput(null);
      slots.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-display text-xl font-semibold">{formatDate(date, true)}</h2>
          {day.blocked ? (
            <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-800">Closed</span>
          ) : (
            <span className="rounded-full bg-pistachio/40 px-3 py-1 text-xs font-bold text-pistachio-deep">Open</span>
          )}
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-sugar text-xs uppercase tracking-wider text-cocoa-soft">
            <tr>
              <th scope="col" className="px-5 py-2.5">Slot</th>
              <th scope="col" className="px-5 py-2.5">Booked</th>
              <th scope="col" className="px-5 py-2.5">Load</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {day.slots.map((s) => {
              const pct = s.capacity ? Math.min(100, Math.round((s.booked / s.capacity) * 100)) : 0;
              return (
                <tr key={s.id}>
                  <td className="px-5 py-3 font-semibold">{s.label}</td>
                  <td className="px-5 py-3 tabular-nums">
                    {s.booked} / {s.capacity}
                    {s.blocked ? " (blocked)" : ""}
                  </td>
                  <td className="px-5 py-3">
                    <div className="h-2 w-full max-w-40 overflow-hidden rounded-full bg-sugar" aria-hidden="true">
                      <div className={`h-full rounded-full ${pct >= 100 ? "bg-raspberry" : "bg-pistachio-deep"}`} style={{ width: `${pct}%` }} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-4">
        <div className="card p-5">
          <h3 className="font-semibold">Open or close this day</h3>
          <p className="mt-1 text-sm text-cocoa-soft">Closing stops new orders for this date. Existing orders stay.</p>
          <button type="button" className={`${day.blocked ? "btn-primary" : "btn-dark"} mt-4 w-full`} disabled={busy} onClick={() => void update({ blocked: !day.blocked })}>
            {day.blocked ? "Re-open this day" : "Close this day"}
          </button>
        </div>
        <form
          className="card p-5"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(capValue);
            if (!Number.isInteger(n) || n < 0 || n > 100) {
              setError("Capacity must be a whole number between 0 and 100.");
              return;
            }
            void update({ capacity: n });
          }}
        >
          <label htmlFor="cap" className="font-semibold">
            Cakes per slot
          </label>
          <p className="mt-1 text-sm text-cocoa-soft">How many orders each slot on this day can take.</p>
          <div className="mt-3 flex gap-2">
            <input id="cap" type="number" min={0} max={100} className="input" value={capValue} onChange={(e) => setCapacityInput({ date, value: e.target.value })} />
            <button type="submit" className="btn-dark" disabled={busy}>
              Save
            </button>
          </div>
        </form>
        <ErrorNote>{error}</ErrorNote>
      </div>
    </div>
  );
}

// ---------------- Cakes ----------------

function CakesTab() {
  const cakes = useApi("admin-cakes", (signal) => adminListCakes(signal));
  if (cakes.error) return <ErrorNote>{errorMessage(cakes.error)}</ErrorNote>;
  if (!cakes.data) return <Spinner label="Loading cakes" />;
  return (
    <div>
      <p className="mb-4 text-sm text-cocoa-soft">
        Prices are in rupees. Changes go live on the website straight away. Photos: JPEG, PNG or WebP, ideally square and at least 1200 px.
      </p>
      <ul className="space-y-3">
        {cakes.data.map((c) => (
          <CakeAdminRow key={`${c.id}:${c.available}:${c.imageUrl}:${c.sizes.map((s) => s.price.amount).join(",")}`} cake={c} onSaved={cakes.reload} />
        ))}
      </ul>
    </div>
  );
}

function CakeAdminRow({ cake, onSaved }: { cake: Cake; onSaved: () => void }) {
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(cake.sizes.map((s) => [s.id, paiseToRupeesInput(s.price.amount)])),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const dirty = cake.sizes.some((s) => rupeesToPaise(prices[s.id] ?? "") !== s.price.amount);

  const save = async (next: Cake, what: string) => {
    setBusy(what);
    setError(null);
    setSaved(null);
    try {
      await adminSaveCake(next);
      setSaved("Saved");
      showToast(`${next.name}: saved`);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const savePrices = () => {
    const sizes = cake.sizes.map((s) => ({ ...s, price: { amount: rupeesToPaise(prices[s.id] ?? ""), currency: s.price.currency || "INR" } }));
    if (sizes.some((s) => !Number.isFinite(s.price.amount) || s.price.amount <= 0)) {
      setError("Every price must be a positive number of rupees.");
      return;
    }
    void save({ ...cake, sizes }, "prices");
  };

  const upload = async (file: File) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setError("Please choose a JPEG, PNG or WebP image.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("That image is over 10 MB. Please use a smaller one.");
      return;
    }
    setBusy("photo");
    setError(null);
    setSaved(null);
    try {
      const { uploadUrl, imageUrl } = await adminImageUploadUrl(cake.id, file.type);
      await uploadToSignedUrl(uploadUrl, file);
      await adminSaveCake({ ...cake, imageUrl });
      setSaved("Photo updated");
      showToast(`${cake.name}: photo updated`);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className={`card grid gap-5 p-5 md:grid-cols-[120px_1fr_1.3fr] ${cake.available ? "" : "opacity-80"}`}>
      <div className="space-y-2">
        <CakeImage id={cake.id} name={cake.name} imageUrl={cake.imageUrl} className="aspect-square w-full max-w-[120px] rounded-2xl" />
        <label className="btn-ghost btn-sm w-full max-w-[120px] cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-raspberry">
          {busy === "photo" ? "Uploading…" : "New photo"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={busy !== null}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
        </label>
      </div>

      <div>
        <p className="font-display text-xl font-semibold">{cake.name}</p>
        <p className="text-xs text-cocoa-soft">{cake.id}</p>
        <label className="mt-4 flex items-center gap-3 text-sm font-semibold">
          <input
            type="checkbox"
            role="switch"
            className="h-5 w-5 accent-pistachio-deep"
            checked={cake.available}
            disabled={busy !== null}
            onChange={(e) => void save({ ...cake, available: e.target.checked }, "available")}
          />
          {cake.available ? "On the menu" : "Hidden from customers"}
        </label>
        <p className="mt-2 text-xs text-cocoa-soft">Lead time {cake.leadTimeHours} h</p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          savePrices();
        }}
      >
        <fieldset>
          <legend className="label">Prices (₹)</legend>
          <div className="space-y-2">
            {cake.sizes.map((s) => (
              <div key={s.id} className="flex items-center gap-3">
                <label htmlFor={`p-${cake.id}-${s.id}`} className="w-36 text-sm">
                  {s.label} <span className="text-cocoa-soft">· serves {s.serves}</span>
                </label>
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-cocoa-soft" aria-hidden="true">
                    ₹
                  </span>
                  <input
                    id={`p-${cake.id}-${s.id}`}
                    inputMode="decimal"
                    className="input py-2 pl-7"
                    value={prices[s.id] ?? ""}
                    onChange={(e) => setPrices((p) => ({ ...p, [s.id]: e.target.value }))}
                  />
                </div>
              </div>
            ))}
          </div>
        </fieldset>
        <div className="mt-3 flex items-center gap-3">
          <button type="submit" className="btn-dark btn-sm" disabled={!dirty || busy !== null}>
            {busy === "prices" ? "Saving…" : "Save prices"}
          </button>
          {saved && <span className="text-sm font-medium text-pistachio-deep">{saved}</span>}
        </div>
        <ErrorNote className="mt-2">{error}</ErrorNote>
      </form>
    </li>
  );
}
