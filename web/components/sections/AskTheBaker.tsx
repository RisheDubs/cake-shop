"use client";

// Call-to-action band for the AI assistant. Swappable section (see README: GetLayers).
import { openChat } from "@/lib/routes";

const PROMPTS = [
  "Eggless cake for 12 people on Saturday?",
  "What's good for an anniversary?",
  "Something without nuts for a kid's birthday",
];

export default function AskTheBaker() {
  return (
    <section aria-labelledby="ask-title" className="py-16 sm:py-20">
      <div className="container-page">
        <div className="relative overflow-hidden rounded-[2rem] bg-cocoa px-6 py-12 text-cream sm:px-12 sm:py-14">
          <div aria-hidden="true" className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-raspberry/40 blur-3xl" />
          <div aria-hidden="true" className="absolute -bottom-28 left-10 h-64 w-64 rounded-full bg-pistachio/25 blur-3xl" />
          <div className="relative grid gap-8 lg:grid-cols-[1.2fr_1fr] lg:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-rose">Not sure what to pick?</p>
              <h2 id="ask-title" className="mt-3 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
                Ask the baker. Real prices, real delivery slots.
              </h2>
              <p className="mt-4 max-w-xl text-cream/85">
                Tell us the occasion, how many people and any allergies. Our assistant checks the actual menu and slots and
                can put a cake in your cart for you.
              </p>
            </div>
            <ul className="flex flex-col gap-2.5">
              {PROMPTS.map((p) => (
                <li key={p}>
                  <button
                    type="button"
                    onClick={() => openChat(p)}
                    className="w-full rounded-2xl border border-cream/20 bg-cream/5 px-5 py-3.5 text-left text-sm font-medium text-cream transition hover:border-cream/50 hover:bg-cream/10"
                  >
                    &ldquo;{p}&rdquo;
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
