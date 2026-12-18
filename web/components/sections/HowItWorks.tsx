// "How it works" strip. Swappable section (see README: GetLayers).
const STEPS = [
  {
    title: "Pick your cake",
    body: "Hover or tap any cake to see ingredients, allergens, sizes and prices up front.",
    icon: "M4 15h16v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4Zm0 0c0-3 3.6-5 8-5s8 2 8 5M12 10V6m0 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
  },
  {
    title: "Choose a slot",
    body: "Select a delivery date and a two-hour window. We show only slots we can bake for in time.",
    icon: "M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm-1 5h16M8 3v4m8-4v4",
  },
  {
    title: "Pay securely",
    body: "UPI, cards or net banking through Cashfree. You get a confirmation as soon as it's paid.",
    icon: "M3 7h18v10H3V7Zm0 4h18M7 15h3",
  },
  {
    title: "We bake & deliver",
    body: "Baked fresh for your day and brought to your door across Bengaluru. Track it in your account.",
    icon: "M3 7h11v9H3V7Zm11 3h4l3 3v3h-7v-6ZM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 bg-ivory py-16 sm:py-20">
      <div className="container-page">
        <p className="eyebrow">How it works</p>
        <h2 id="how-title" className="mt-3 max-w-2xl font-display text-3xl font-semibold tracking-tight text-cocoa sm:text-4xl">
          From our oven to your table in four easy steps
        </h2>
        <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative rounded-3xl border border-line bg-cream p-6">
              <span className="absolute right-5 top-4 font-display text-5xl font-semibold text-rose" aria-hidden="true">
                {i + 1}
              </span>
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cocoa text-cream">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={s.icon} />
                </svg>
              </span>
              <h3 className="mt-5 font-display text-xl font-semibold text-cocoa">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-cocoa-soft">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
