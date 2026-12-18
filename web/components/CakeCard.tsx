"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { Cake } from "@/lib/api";
import { formatMoney, leadTimeText, titleCase } from "@/lib/format";
import { cakeHref } from "@/lib/routes";
import CakeImage from "./CakeImage";
import { AllergenChips, EgglessBadge, isEggless } from "./Allergens";

/**
 * Gallery card. The details panel (ingredients, allergens, sizes, lead time) slides over the
 * photo on hover (desktop), when the "View" link has keyboard focus, and on tap via the
 * "Details" toggle (touch screens). All details come from the same /v1/cakes payload.
 */
export default function CakeCard({ cake, index = 0 }: { cake: Cake; index?: number }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const sizes = [...(cake.sizes ?? [])].sort((a, b) => a.price.amount - b.price.amount);
  const from = sizes[0]?.price;
  const eggless = isEggless(cake.tags);
  const otherTags = (cake.tags ?? []).filter((t) => !["eggless", "egg-free"].includes(t.toLowerCase()));

  return (
    <article
      data-open={open}
      className="group card relative flex flex-col overflow-hidden transition duration-300 hover:-translate-y-1 hover:shadow-lift has-[a:focus-visible]:shadow-lift animate-rise"
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
      onMouseLeave={() => setOpen(false)}
    >
      <div className="relative aspect-[4/5] sm:aspect-[5/6]">
        <CakeImage id={cake.id} name={cake.name} imageUrl={cake.imageUrl} className="h-full w-full" sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />

        {/* badges on the photo */}
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {eggless && <EgglessBadge />}
          {otherTags.slice(0, 2).map((t) => (
            <span key={t} className="rounded-full bg-ivory/90 px-2.5 py-1 text-xs font-semibold text-cocoa backdrop-blur">
              {titleCase(t)}
            </span>
          ))}
        </div>

        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-ivory/95 px-3.5 py-2 text-xs font-semibold text-cocoa shadow-soft backdrop-blur transition hover:bg-white"
        >
          {open ? "Hide details" : "Details"}
          <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 transition ${open ? "rotate-180" : ""}`} fill="currentColor" aria-hidden="true">
            <path d="M10 6l5 6H5z" />
          </svg>
        </button>

        {/* reveal panel */}
        <div
          id={panelId}
          className="absolute inset-0 flex translate-y-full flex-col overflow-y-auto bg-cocoa/[0.94] p-5 pb-16 text-cream opacity-0 backdrop-blur-sm transition duration-300 ease-out
            group-hover:translate-y-0 group-hover:opacity-100 group-has-[a:focus-visible]:translate-y-0 group-has-[a:focus-visible]:opacity-100
            group-data-[open=true]:translate-y-0 group-data-[open=true]:opacity-100 motion-reduce:transition-none"
        >
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-rose">Sizes &amp; prices</h4>
          <ul className="mt-2 divide-y divide-cream/10">
            {sizes.map((s) => (
              <li key={s.id} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                <span>
                  <span className="font-semibold">{s.label}</span>
                  <span className="text-cream/80"> · serves {s.serves}</span>
                </span>
                <span className="font-semibold tabular-nums">{formatMoney(s.price)}</span>
              </li>
            ))}
          </ul>

          <h4 className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-rose">Ingredients</h4>
          <p className="mt-1.5 text-sm leading-relaxed text-cream/90">{(cake.ingredients ?? []).join(", ") || "Ask the baker"}</p>

          <h4 className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-rose">Allergens</h4>
          <div className="mt-2">
            <AllergenChips allergens={cake.allergens} size="sm" />
          </div>

          <p className="mt-4 flex items-center gap-2 text-sm text-cream/90">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" strokeLinecap="round" />
            </svg>
            {leadTimeText(cake.leadTimeHours)}
          </p>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-xl font-semibold leading-tight text-cocoa sm:text-2xl">{cake.name}</h3>
          {from && (
            <p className="shrink-0 text-right text-sm text-cocoa-soft">
              from <span className="block font-display text-lg font-semibold text-cocoa">{formatMoney(from)}</span>
            </p>
          )}
        </div>
        <p className="line-clamp-2 text-sm leading-relaxed text-cocoa-soft">{cake.description}</p>
        <div className="mt-auto flex items-center justify-between gap-3 pt-1">
          <span className="text-xs font-medium text-cocoa-soft">
            {sizes.length} size{sizes.length === 1 ? "" : "s"} · up to {Math.max(0, ...sizes.map((s) => s.serves))} people
          </span>
          <Link href={cakeHref(cake.id)} className="btn-primary btn-sm" aria-label={`View ${cake.name}`}>
            View
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M7 4l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        </div>
      </div>
    </article>
  );
}

export function CakeCardSkeleton() {
  return (
    <div className="card overflow-hidden" aria-hidden="true">
      <div className="aspect-[4/5] animate-pulse bg-sugar sm:aspect-[5/6]" />
      <div className="space-y-3 p-5">
        <div className="h-6 w-2/3 animate-pulse rounded-full bg-sugar" />
        <div className="h-4 w-full animate-pulse rounded-full bg-sugar" />
        <div className="h-4 w-1/2 animate-pulse rounded-full bg-sugar" />
      </div>
    </div>
  );
}
