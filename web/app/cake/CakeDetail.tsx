"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { errorMessage, getCake, getQuote, type Cake } from "@/lib/api";
import { SHOP_NAME } from "@/lib/config";
import { addToCart, MAX_MESSAGE, MAX_QTY } from "@/lib/cart";
import { formatMoney, leadTimeText, titleCase } from "@/lib/format";
import { showToast } from "@/lib/toast";
import { isNotFound, useApi } from "@/lib/useApi";
import CakeImage from "@/components/CakeImage";
import { AllergenChips, EgglessBadge, isEggless } from "@/components/Allergens";
import { CenteredMessage, ErrorNote, PageLoading, Spinner } from "@/components/ui/bits";

export default function CakeDetail() {
  const id = useSearchParams().get("id") ?? "";
  const cake = useApi(id ? `cake:${id}` : null, (signal) => getCake(id, signal));

  if (!id) return <CenteredMessage title="Which cake?" action={{ href: "/#menu", label: "See the menu" }} />;
  if (cake.error) {
    return isNotFound(cake.error) ? (
      <CenteredMessage title="We couldn't find that cake" action={{ href: "/#menu", label: "See the menu" }}>
        It may have been taken off the menu.
      </CenteredMessage>
    ) : (
      <CenteredMessage title="Something went wrong" action={{ href: "/#menu", label: "Back to the menu" }}>
        {errorMessage(cake.error)}
      </CenteredMessage>
    );
  }
  if (!cake.data) return <PageLoading />;
  return <Detail key={cake.data.id} cake={cake.data} />;
}

function Detail({ cake }: { cake: Cake }) {
  const sizes = [...cake.sizes].sort((a, b) => a.price.amount - b.price.amount);
  const [sizeId, setSizeId] = useState(sizes[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  const [message, setMessage] = useState("");

  useEffect(() => {
    document.title = `${cake.name} · ${SHOP_NAME}`;
  }, [cake.name]);

  const quote = useApi(sizeId && cake.available ? `q:${cake.id}:${sizeId}:${qty}` : null, (signal) =>
    getQuote(cake.id, sizeId, qty, signal),
  );
  const size = sizes.find((s) => s.id === sizeId);
  const eggless = isEggless(cake.tags);

  const add = () => {
    if (!size) return;
    const unit = quote.data ? Math.round(quote.data.total.amount / quote.data.quantity) : size.price.amount;
    const res = addToCart({
      cakeId: cake.id,
      cakeName: cake.name,
      sizeId: size.id,
      sizeLabel: size.label,
      quantity: qty,
      messageOnCake: message,
      unitPricePaise: unit,
      imageUrl: cake.imageUrl,
    });
    if (!res.ok) showToast(res.reason);
    else showToast(`${cake.name} (${size.label}) added to your cart`, { label: "View cart", href: "/cart/" });
  };

  return (
    <div className="container-page py-6 sm:py-10">
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-cocoa-soft">
        <Link href="/#menu" className="hover:text-cocoa">
          ← All cakes
        </Link>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <CakeImage
            id={cake.id}
            name={cake.name}
            imageUrl={cake.imageUrl}
            priority
            className="aspect-square w-full rounded-[2rem] shadow-lift"
          />
        </div>

        <div>
          <div className="flex flex-wrap gap-2">
            {eggless && <EgglessBadge />}
            {(cake.occasions ?? []).map((o) => (
              <span key={o} className="rounded-full bg-sugar px-2.5 py-1 text-xs font-semibold text-cocoa">
                {titleCase(o)}
              </span>
            ))}
          </div>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-tight tracking-tight text-cocoa sm:text-5xl">{cake.name}</h1>
          <p className="mt-4 text-lg leading-relaxed text-cocoa-soft">{cake.description}</p>

          {!cake.available && (
            <ErrorNote className="mt-6">This cake isn&rsquo;t available right now. Have a look at the rest of the menu.</ErrorNote>
          )}

          <form
            className="mt-8 space-y-7"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <fieldset>
              <legend className="label">Choose a size</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {sizes.map((s) => (
                  <label
                    key={s.id}
                    className="relative flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 border-line bg-ivory p-4 transition hover:border-cocoa/30 has-[:checked]:border-raspberry has-[:checked]:bg-white has-[:checked]:shadow-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-raspberry/40"
                  >
                    <input
                      type="radio"
                      name="size"
                      value={s.id}
                      checked={sizeId === s.id}
                      onChange={() => setSizeId(s.id)}
                      className="sr-only"
                    />
                    <span>
                      <span className="block font-semibold text-cocoa">{s.label}</span>
                      <span className="text-sm text-cocoa-soft">Serves about {s.serves}</span>
                    </span>
                    <span className="font-display text-lg font-semibold text-cocoa">{formatMoney(s.price)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
              <div>
                <label htmlFor="qty" className="label">
                  Quantity
                </label>
                <div className="inline-flex items-center rounded-full border border-line bg-white">
                  <button type="button" className="h-11 w-11 rounded-full text-lg font-semibold hover:bg-sugar disabled:opacity-40" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Decrease quantity">
                    −
                  </button>
                  <input
                    id="qty"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_QTY}
                    value={qty}
                    onChange={(e) => setQty(Math.max(1, Math.min(MAX_QTY, Number(e.target.value) || 1)))}
                    className="w-12 bg-transparent text-center text-base font-semibold [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <button type="button" className="h-11 w-11 rounded-full text-lg font-semibold hover:bg-sugar disabled:opacity-40" onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))} disabled={qty >= MAX_QTY} aria-label="Increase quantity">
                    +
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="msg" className="label">
                  Message on the cake <span className="font-normal text-cocoa-soft">(optional)</span>
                </label>
                <input
                  id="msg"
                  className="input"
                  maxLength={MAX_MESSAGE}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Happy Birthday Asha"
                  aria-describedby="msg-count"
                />
                <p id="msg-count" className="mt-1 text-right text-xs text-cocoa-soft">
                  {message.length}/{MAX_MESSAGE}
                </p>
              </div>
            </div>

            <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div aria-live="polite">
                <p className="text-sm text-cocoa-soft">Price{qty > 1 ? ` for ${qty}` : ""}</p>
                <p className="font-display text-3xl font-semibold text-cocoa">
                  {quote.data ? formatMoney(quote.data.total) : size ? formatMoney({ amount: size.price.amount * qty, currency: "INR" }) : "—"}
                </p>
                {quote.loading && <Spinner label="Checking price" />}
                {quote.error ? <p className="text-sm text-warn">{errorMessage(quote.error)}</p> : null}
              </div>
              <button type="submit" className="btn-primary px-8 py-4 text-base" disabled={!cake.available || !size}>
                Add to cart
              </button>
            </div>
          </form>

          <div className="mt-10 grid gap-6 border-t border-line pt-8 sm:grid-cols-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-cocoa-soft">Ingredients</h2>
              <p className="mt-2 leading-relaxed text-cocoa">{(cake.ingredients ?? []).join(", ") || "Ask the baker"}</p>
            </div>
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-cocoa-soft">Allergens</h2>
              <div className="mt-2">
                <AllergenChips allergens={cake.allergens} />
              </div>
            </div>
            <div className="sm:col-span-2">
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-cocoa-soft">Ordering ahead</h2>
              <p className="mt-2 text-cocoa">
                {leadTimeText(cake.leadTimeHours)} ({cake.leadTimeHours} hours notice). You&rsquo;ll pick a delivery slot at checkout.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
