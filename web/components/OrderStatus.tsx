import type { OrderStatus } from "@/lib/api";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: "Awaiting payment",
  paid: "Paid",
  baking: "Baking",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

const STATUS_STYLE: Record<OrderStatus, string> = {
  pending_payment: "bg-butter text-[#6b4a00]",
  paid: "bg-pistachio/40 text-pistachio-deep",
  baking: "bg-rose text-raspberry-dark",
  out_for_delivery: "bg-[#dbe8f7] text-[#1f4a7a]",
  delivered: "bg-pistachio-deep text-white",
  cancelled: "bg-sugar text-cocoa-soft",
  refunded: "bg-sugar text-cocoa-soft",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[status] ?? "bg-sugar text-cocoa"}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

const FLOW: OrderStatus[] = ["pending_payment", "paid", "baking", "out_for_delivery", "delivered"];
const FLOW_TEXT: Record<string, string> = {
  pending_payment: "Order placed",
  paid: "Payment received",
  baking: "In the oven",
  out_for_delivery: "On the way",
  delivered: "Delivered",
};

export function StatusTimeline({ status }: { status: OrderStatus }) {
  if (status === "cancelled" || status === "refunded") {
    return (
      <div className="rounded-2xl border border-line bg-sugar p-5">
        <p className="font-display text-xl font-semibold text-cocoa">
          {status === "refunded" ? "Cancelled and refunded" : "This order was cancelled"}
        </p>
        <p className="mt-1 text-sm text-cocoa-soft">
          {status === "refunded"
            ? "Your payment has been refunded. Banks usually take 5–7 working days to show it."
            : "The delivery slot has been released. If you had paid, the refund will follow."}
        </p>
      </div>
    );
  }
  const current = FLOW.indexOf(status);
  return (
    <ol className="grid gap-0 sm:grid-cols-5" aria-label="Order progress">
      {FLOW.map((s, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <li key={s} className="relative flex items-center gap-3 pb-5 sm:flex-col sm:items-start sm:pb-0" aria-current={now ? "step" : undefined}>
            {/* connector */}
            {i < FLOW.length - 1 && (
              <span
                aria-hidden="true"
                className={`absolute left-[15px] top-8 h-[calc(100%-1.5rem)] w-0.5 sm:left-8 sm:top-[15px] sm:h-0.5 sm:w-[calc(100%-2rem)] ${
                  i < current ? "bg-raspberry" : "bg-line"
                }`}
              />
            )}
            <span
              className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                done
                  ? "border-raspberry bg-raspberry text-white"
                  : now
                    ? "border-raspberry bg-ivory text-raspberry ring-4 ring-rose"
                    : "border-line bg-ivory text-cocoa-soft"
              }`}
            >
              {done ? (
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
                  <path d="M5 10.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : (
                i + 1
              )}
            </span>
            <span className={`text-sm sm:mt-2 ${now ? "font-semibold text-cocoa" : done ? "text-cocoa" : "text-cocoa-soft"}`}>
              {FLOW_TEXT[s]}
              <span className="sr-only">{done ? " (done)" : now ? " (current)" : ""}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
