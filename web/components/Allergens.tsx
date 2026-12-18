import { titleCase } from "@/lib/format";

// The four allergens customers ask about most get a strong, labelled warning chip.
const MAJOR: Record<string, { label: string; icon: string }> = {
  nuts: { label: "Nuts", icon: "M12 3c3 0 6 3 6 7 0 5-3 11-6 11s-6-6-6-11c0-4 3-7 6-7Zm0 3v12" },
  eggs: { label: "Eggs", icon: "M12 3c3.5 0 6.5 5.5 6.5 10a6.5 6.5 0 0 1-13 0C5.5 8.5 8.5 3 12 3Z" },
  gluten: { label: "Gluten", icon: "M12 21V9m0 0c-2-1-3-3-3-5 2 0 3 2 3 5Zm0 0c2-1 3-3 3-5-2 0-3 2-3 5Zm0 4c-2-1-3.5-2.5-3.5-4.5 2 0 3.5 2 3.5 4.5Zm0 0c2-1 3.5-2.5 3.5-4.5-2 0-3.5 2-3.5 4.5Z" },
  dairy: { label: "Dairy", icon: "M9 3h6v3l2 3v12H7V9l2-3V3Zm-2 8h10" },
};

function normalise(a: string) {
  const s = a.trim().toLowerCase();
  if (s === "egg") return "eggs";
  if (s === "nut" || s === "tree nuts" || s === "peanuts") return "nuts";
  if (s === "milk") return "dairy";
  if (s === "wheat") return "gluten";
  return s;
}

export function AllergenChips({ allergens, size = "md" }: { allergens: string[] | null | undefined; size?: "sm" | "md" }) {
  const list = (allergens ?? []).map(normalise);
  if (list.length === 0) {
    return <p className="text-sm text-pistachio-deep">No common allergens listed.</p>;
  }
  const pad = size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-sm";
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Allergens">
      {list.map((a) => {
        const major = MAJOR[a];
        return (
          <li
            key={a}
            className={`inline-flex items-center gap-1 rounded-full font-semibold ${pad} ${
              major ? "bg-warn-bg text-warn ring-1 ring-warn/25" : "bg-sugar text-cocoa"
            }`}
          >
            {major && (
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={major.icon} />
              </svg>
            )}
            <span>Contains {major ? major.label.toLowerCase() : titleCase(a).toLowerCase()}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Eggless only when the bakery tagged it so (we never infer it from missing allergens). */
export function isEggless(tags: string[] | null | undefined) {
  const t = (tags ?? []).map((x) => x.toLowerCase());
  return t.includes("eggless") || t.includes("egg-free") || t.includes("vegan");
}

export function EgglessBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-pistachio-deep px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-white ${className}`}
    >
      <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px] border-2 border-white">
        <span className="m-auto block h-1 w-1 translate-y-[1px] rounded-full bg-white" />
      </span>
      Eggless
    </span>
  );
}
