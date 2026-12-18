"use client";

// The menu: GET /v1/cakes, with occasion + tag chips derived from the data and passed back to
// the API as ?occasion=&tag=. Swappable section (see README: GetLayers) — keep the data logic.
import { useMemo, useState } from "react";
import { errorMessage, listCakes } from "@/lib/api";
import { primeCakes } from "@/lib/cakeCache";
import { titleCase } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import CakeCard, { CakeCardSkeleton } from "../CakeCard";

export default function MenuGallery() {
  const [occasion, setOccasion] = useState("");
  const [tag, setTag] = useState("");

  // Unfiltered list: source of the filter chips.
  const all = useApi("all", (signal) =>
    listCakes({}, signal).then((c) => {
      primeCakes(c);
      return c;
    }),
  );
  const filtered = useApi(occasion || tag ? `o=${occasion}&t=${tag}` : null, (signal) => listCakes({ occasion, tag }, signal));

  const occasions = useMemo(() => uniq((all.data ?? []).flatMap((c) => c.occasions ?? [])), [all.data]);
  const tags = useMemo(() => uniq((all.data ?? []).flatMap((c) => c.tags ?? [])), [all.data]);

  const active = occasion || tag;
  const cakes = active ? filtered.data : all.data;
  const loading = active ? filtered.loading : all.loading;
  const error = active ? filtered.error : all.error;

  return (
    <section id="menu" aria-labelledby="menu-title" className="scroll-mt-20 py-14 sm:py-20">
      <div className="container-page">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">The menu</p>
            <h2 id="menu-title" className="mt-3 font-display text-4xl font-semibold tracking-tight text-cocoa sm:text-5xl">
              Today&rsquo;s cakes
            </h2>
            <p className="mt-3 max-w-xl text-cocoa-soft">
              <span className="hidden sm:inline">Hover over</span>
              <span className="sm:hidden">Tap &ldquo;Details&rdquo; on</span> a cake to see what&rsquo;s inside, the sizes and prices.
            </p>
          </div>
          {active && (
            <button type="button" className="btn-ghost btn-sm self-start sm:self-auto" onClick={() => { setOccasion(""); setTag(""); }}>
              Clear filters
            </button>
          )}
        </div>

        {(occasions.length > 0 || tags.length > 0) && (
          <div className="mt-8 space-y-3">
            {occasions.length > 0 && (
              <FilterRow label="Occasion" options={occasions} value={occasion} onChange={setOccasion} />
            )}
            {tags.length > 0 && <FilterRow label="Dietary & more" options={tags} value={tag} onChange={setTag} />}
          </div>
        )}

        <div className="mt-10" aria-live="polite" aria-busy={loading}>
          {error ? (
            <div className="card flex flex-col items-start gap-4 p-8">
              <p className="font-display text-2xl font-semibold">The menu didn&rsquo;t load</p>
              <p className="text-cocoa-soft">{errorMessage(error)}</p>
              <button type="button" className="btn-dark" onClick={active ? filtered.reload : all.reload}>
                Try again
              </button>
            </div>
          ) : loading || !cakes ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <CakeCardSkeleton key={i} />
              ))}
            </div>
          ) : cakes.length === 0 ? (
            <div className="card p-10 text-center">
              <p className="font-display text-2xl font-semibold">No cakes match</p>
              <p className="mt-2 text-cocoa-soft">Try another filter, or ask the baker for something special.</p>
            </div>
          ) : (
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {cakes.map((c, i) => (
                <li key={c.id} className="flex">
                  <div className="w-full">
                    <CakeCard cake={c} index={i} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function FilterRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-3">
      <span className="w-28 shrink-0 text-xs font-semibold uppercase tracking-wider text-cocoa-soft">{label}</span>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <button type="button" className="chip shrink-0" aria-pressed={value === ""} onClick={() => onChange("")}>
          All
        </button>
        {options.map((o) => (
          <button key={o} type="button" className="chip shrink-0" aria-pressed={value === o} onClick={() => onChange(value === o ? "" : o)}>
            {titleCase(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

function uniq(list: string[]) {
  return Array.from(new Set(list.map((s) => s.toLowerCase()))).sort();
}
