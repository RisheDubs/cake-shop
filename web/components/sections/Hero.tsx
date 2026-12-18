"use client";

// Home hero. Swappable: replace this file with a GetLayers hero section, keep the export name.
import CakeArt from "../CakeArt";
import { SHOP_CITY } from "@/lib/config";
import { openChat } from "@/lib/routes";

export default function Hero() {
  return (
    <section className="relative overflow-hidden" aria-labelledby="hero-title">
      {/* soft background shapes */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-rose/60 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 -left-40 h-[30rem] w-[30rem] rounded-full bg-pistachio/30 blur-3xl" />

      <div className="container-page relative grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:py-24">
        <div className="animate-rise">
          <p className="eyebrow">Baked to order in {SHOP_CITY}</p>
          <h1 id="hero-title" className="mt-4 font-display text-[2.6rem] font-semibold leading-[1.04] tracking-tight text-cocoa sm:text-6xl lg:text-7xl">
            Cakes worth <em className="pr-[0.08em] font-normal italic text-raspberry">gathering</em> for.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-cocoa-soft">
            Small-batch cakes made fresh for your day: real butter, real fruit, plenty of eggless options. Pick a cake, choose a
            delivery slot, and we&rsquo;ll bring it to your door.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#menu" className="btn-primary px-7 py-3.5 text-base">
              Browse the cakes
            </a>
            <button type="button" onClick={() => openChat()} className="btn-ghost px-6 py-3.5 text-base">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-pistachio-deep" />
              Ask the baker
            </button>
          </div>
          <ul className="mt-9 grid max-w-lg grid-cols-3 gap-4 text-sm">
            {[
              ["Fresh", "baked the day you get it"],
              ["Eggless", "options on the menu"],
              ["2-hour", "delivery slots"],
            ].map(([a, b]) => (
              <li key={a} className="border-l-2 border-rose pl-3">
                <span className="block font-display text-lg font-semibold text-cocoa">{a}</span>
                <span className="text-cocoa-soft">{b}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative mx-auto w-full max-w-md lg:max-w-none" aria-hidden="true">
          <div className="animate-float relative z-10 overflow-hidden rounded-[2.5rem] shadow-lift ring-8 ring-ivory">
            <CakeArt id="chocolate-truffle" name="Chocolate Truffle" className="block h-auto w-full" />
          </div>
          <div className="absolute -left-4 bottom-[-1.5rem] z-20 w-[42%] overflow-hidden rounded-[1.75rem] shadow-lift ring-4 ring-ivory sm:-left-10">
            <CakeArt id="pistachio-rose" name="Pistachio Rose" className="block h-auto w-full" />
          </div>
          <div className="absolute -right-3 -top-6 z-20 w-[36%] overflow-hidden rounded-[1.5rem] shadow-lift ring-4 ring-ivory sm:-right-8">
            <CakeArt id="red-velvet" name="Red Velvet" className="block h-auto w-full" />
          </div>
          <div className="absolute bottom-6 right-0 z-30 rounded-2xl bg-ivory px-4 py-3 shadow-lift sm:-right-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-pistachio-deep">Today&rsquo;s favourite</p>
            <p className="font-display text-lg font-semibold text-cocoa">Chocolate Truffle</p>
          </div>
        </div>
      </div>
    </section>
  );
}
