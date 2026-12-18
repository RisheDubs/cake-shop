import type { Money } from "./api";

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

/** Formats integer paise as rupees, e.g. 85000 -> "₹850". */
export function formatPaise(paise: number): string {
  return inr.format(paise / 100);
}

export function formatMoney(m: Money | undefined | null): string {
  return m ? formatPaise(m.amount) : "";
}

/** Rupees typed by the owner -> integer paise. Returns NaN for invalid input. */
export function rupeesToPaise(input: string): number {
  const n = Number(input.trim().replace(/[,₹\s]/g, ""));
  if (!Number.isFinite(n) || n < 0) return NaN;
  return Math.round(n * 100);
}

export function paiseToRupeesInput(paise: number): string {
  const r = paise / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
}

/** Today's date in India (YYYY-MM-DD), independent of the browser's time zone. */
export function todayIST(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** "2026-12-24" -> "Thu, 24 Dec" */
export function formatDate(iso: string, withYear = false): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  }).format(date);
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function leadTimeText(hours: number): string {
  if (!hours) return "Same-day possible";
  if (hours < 24) return `Order ${hours} hours ahead`;
  const days = Math.round(hours / 24);
  return days === 1 ? "Order 1 day ahead" : `Order ${days} days ahead`;
}

export function titleCase(s: string): string {
  return s
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** "16-18" -> "4 – 6 pm" (best effort; the contract gives slot ids like HH-HH). */
export function slotIdLabel(id: string): string {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(id);
  if (!m) return id;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const h = (n: number) => `${n % 12 || 12}`;
  const ap = (n: number) => (n < 12 ? "am" : "pm");
  return ap(a) === ap(b) ? `${h(a)} – ${h(b)} ${ap(b)}` : `${h(a)} ${ap(a)} – ${h(b)} ${ap(b)}`;
}
