// Illustrated SVG cake used whenever a real photo is missing or fails to load.
// Colours and toppings are derived from the cake's id/name, so "chocolate" looks
// chocolatey, "red velvet" is deep red with cream, "pistachio" is green + rose, etc.

type Topping = "cherries" | "berries" | "crumbs" | "cubes" | "shavings" | "petals" | "rosettes" | "sprinkles" | "slices";

interface CakePalette {
  bg: string; // card background
  halo: string; // soft circle behind the cake
  sponge: string;
  spongeShade: string;
  filling: string;
  frosting: string;
  frostingShade: string;
  drip: string;
  accent: string; // topping colour
  accent2: string;
  topping: Topping;
}

const PALETTES: Record<string, CakePalette> = {
  chocolate: {
    bg: "#f3e6da", halo: "#ead4c2", sponge: "#5a3424", spongeShade: "#472819", filling: "#c89b78",
    frosting: "#3a2016", frostingShade: "#2a160f", drip: "#3a2016", accent: "#b0244f", accent2: "#f3d9b1", topping: "shavings",
  },
  redvelvet: {
    bg: "#f8e4e4", halo: "#f1cfd2", sponge: "#9b1c31", spongeShade: "#7d1426", filling: "#fbf4ea",
    frosting: "#fbf4ea", frostingShade: "#eadfce", drip: "#fbf4ea", accent: "#b3122e", accent2: "#7d1426", topping: "berries",
  },
  pistachio: {
    bg: "#eef2e2", halo: "#dfe8cb", sponge: "#c9d79f", spongeShade: "#b2c486", filling: "#f6d5dc",
    frosting: "#f9e8ec", frostingShade: "#efd1d8", drip: "#a9c48c", accent: "#d9486f", accent2: "#6f8f45", topping: "petals",
  },
  mango: {
    bg: "#fdf0d6", halo: "#fbe2b0", sponge: "#f6d27a", spongeShade: "#e9bc58", filling: "#fff6e3",
    frosting: "#fff6e3", frostingShade: "#f3e3c3", drip: "#f4a21f", accent: "#f39c12", accent2: "#e67e22", topping: "cubes",
  },
  strawberry: {
    bg: "#fbe6ea", halo: "#f7d0d8", sponge: "#f7e6cf", spongeShade: "#ecd3b3", filling: "#e8577a",
    frosting: "#f9c9d4", frostingShade: "#f0b0c0", drip: "#d63d63", accent: "#d63d63", accent2: "#3f8a3a", topping: "berries",
  },
  blackforest: {
    bg: "#efe4dc", halo: "#e2cfc1", sponge: "#4a2a1d", spongeShade: "#3a2016", filling: "#fbf4ea",
    frosting: "#fbf4ea", frostingShade: "#ebdfcc", drip: "#3a2016", accent: "#a3122a", accent2: "#3a2016", topping: "cherries",
  },
  butterscotch: {
    bg: "#fbefdc", halo: "#f4ddb9", sponge: "#efd3a1", spongeShade: "#e1bd82", filling: "#c9853f",
    frosting: "#fdf3e1", frostingShade: "#f1e0c0", drip: "#c9853f", accent: "#b06a26", accent2: "#e8b04f", topping: "crumbs",
  },
  vanilla: {
    bg: "#fbf3e4", halo: "#f3e5c8", sponge: "#f4e2b8", spongeShade: "#e8d19c", filling: "#f6d5dc",
    frosting: "#fffaf0", frostingShade: "#f2e8d5", drip: "#f6d5dc", accent: "#e8577a", accent2: "#a9c48c", topping: "sprinkles",
  },
  lemon: {
    bg: "#fbf6d8", halo: "#f5ecb0", sponge: "#f7e59a", spongeShade: "#ead27a", filling: "#fffbe8",
    frosting: "#fffbe8", frostingShade: "#f2ecc8", drip: "#f2d23c", accent: "#f2c21b", accent2: "#7aa33b", topping: "slices",
  },
  coffee: {
    bg: "#f1e7dd", halo: "#e5d3c2", sponge: "#a2714f", spongeShade: "#8a5d3f", filling: "#efdcc4",
    frosting: "#d9bc9b", frostingShade: "#c8a580", drip: "#5a3424", accent: "#3a2016", accent2: "#5a3424", topping: "rosettes",
  },
};

const KEYWORDS: [RegExp, keyof typeof PALETTES][] = [
  [/black.?forest|cherry/, "blackforest"],
  [/red.?velvet|velvet/, "redvelvet"],
  [/pista|pistachio|rose|gulkand|kesar/, "pistachio"],
  [/mango|alphonso/, "mango"],
  [/straw|berry|raspberry/, "strawberry"],
  [/butterscotch|caramel|toffee|honey|almond/, "butterscotch"],
  [/lemon|citrus|lime|orange|pineapple/, "lemon"],
  [/coffee|mocha|tiramisu|espresso|hazelnut/, "coffee"],
  [/choc|truffle|cocoa|brownie|fudge|ganache|oreo/, "chocolate"],
  [/vanilla|white|fresh.?cream|funfetti|rainbow/, "vanilla"],
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let t = seed || 1;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function paletteFor(id: string, name = ""): CakePalette {
  const text = `${id} ${name}`.toLowerCase();
  for (const [re, key] of KEYWORDS) if (re.test(text)) return PALETTES[key];
  const keys = Object.keys(PALETTES);
  return PALETTES[keys[hash(text) % keys.length]];
}

/** Background colour for a cake card (used behind photos too). */
export function cakeBg(id: string, name = ""): string {
  return paletteFor(id, name).bg;
}

// Geometry (viewBox 400 x 320)
const CX = 200;
const RX = 112;
const RY = 24;
const TOP = 124;
const BOTTOM = 246;

// Round generated coordinates so server (Node) and browser render identical SVG (no hydration diff).
const r2 = (n: number) => Math.round(n * 100) / 100;

function arcY(x: number, base: number) {
  const t = (x - CX) / RX;
  return r2(base + RY * Math.sqrt(Math.max(0, 1 - t * t)));
}

function band(y: number, h: number) {
  return `M${CX - RX},${y} A${RX},${RY} 0 0 0 ${CX + RX},${y} L${CX + RX},${y + h} A${RX},${RY} 0 0 1 ${CX - RX},${y + h} Z`;
}

export default function CakeArt({
  id,
  name = "",
  className,
  title,
}: {
  id: string;
  name?: string;
  className?: string;
  title?: string;
}) {
  const p = paletteFor(id, name);
  const rand = rng(hash(id + name));
  const tiers = rand() > 0.5 ? 3 : 2;
  const layerH = (BOTTOM - TOP) / tiers;

  // Drips hanging off the top edge
  const drips: { x: number; len: number; w: number }[] = [];
  for (let x = CX - RX + 10; x <= CX + RX - 10; x += 15 + rand() * 9) {
    drips.push({ x: r2(x), len: r2(10 + rand() * 30), w: r2(10 + rand() * 5) });
  }

  // Toppings on the top surface (back to front)
  const items: { x: number; y: number; r: number; rot: number }[] = [];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rand() * 0.4;
    const rr = 0.62 + rand() * 0.18;
    items.push({
      x: r2(CX + Math.cos(a) * RX * rr),
      y: r2(TOP + Math.sin(a) * RY * rr - 4),
      r: r2(6 + rand() * 3),
      rot: r2(rand() * 180),
    });
  }
  items.sort((a, b) => a.y - b.y);

  // Sprinkles in the background
  const confetti = Array.from({ length: 14 }, () => ({
    x: r2(20 + rand() * 360),
    y: r2(16 + rand() * 120),
    rot: r2(rand() * 180),
    c: [p.accent, p.accent2, p.filling][Math.floor(rand() * 3)],
  }));

  return (
    <svg
      viewBox="0 0 400 320"
      className={className}
      role="img"
      aria-label={title ?? `Illustration of ${name || "a cake"}`}
      preserveAspectRatio="xMidYMid meet"
    >
      <rect width="400" height="320" fill={p.bg} />
      <circle cx={CX} cy={170} r={128} fill={p.halo} />
      {confetti.map((c, i) => (
        <rect
          key={i}
          x={c.x}
          y={c.y}
          width="9"
          height="3"
          rx="1.5"
          fill={c.c}
          opacity="0.55"
          transform={`rotate(${c.rot} ${c.x} ${c.y})`}
        />
      ))}

      {/* cake stand */}
      <ellipse cx={CX} cy={300} rx={64} ry={9} fill="#000" opacity="0.07" />
      <path d={`M${CX - 16},262 L${CX - 26},296 L${CX + 26},296 L${CX + 16},262 Z`} fill="#fffdf8" />
      <path d={`M${CX + 4},262 L${CX + 8},296 L${CX + 26},296 L${CX + 16},262 Z`} fill="#000" opacity="0.06" />
      <ellipse cx={CX} cy={296} rx={50} ry={7} fill="#f3ebde" />
      <ellipse cx={CX} cy={BOTTOM + 14} rx={150} ry={20} fill="#efe5d6" />
      <ellipse cx={CX} cy={BOTTOM + 10} rx={150} ry={18} fill="#fffdf8" />

      {/* body: sponge with filling bands */}
      <path
        d={`M${CX - RX},${TOP} L${CX - RX},${BOTTOM} A${RX},${RY} 0 0 0 ${CX + RX},${BOTTOM} L${CX + RX},${TOP} Z`}
        fill={p.sponge}
      />
      {Array.from({ length: tiers - 1 }, (_, i) => (
        <path key={i} d={band(TOP + layerH * (i + 1) - 4, 9)} fill={p.filling} />
      ))}
      {/* right-side shading */}
      <path
        d={`M${CX + 40},${arcY(CX + 40, TOP)} L${CX + 40},${arcY(CX + 40, BOTTOM)} A${RX},${RY} 0 0 0 ${CX + RX},${BOTTOM} L${CX + RX},${TOP} Z`}
        fill={p.spongeShade}
        opacity="0.55"
      />
      {/* piped border at the base */}
      {Array.from({ length: 15 }, (_, i) => {
        const x = r2(CX - RX + 6 + (i * (2 * RX - 12)) / 14);
        return <circle key={i} cx={x} cy={arcY(x, BOTTOM) - 2} r={7.5} fill={p.frosting} stroke={p.frostingShade} strokeWidth="1.5" />;
      })}

      {/* drips */}
      {drips.map((d, i) => {
        const y0 = arcY(d.x, TOP) - 2;
        return <rect key={i} x={d.x - d.w / 2} y={y0} width={d.w} height={d.len + 8} rx={d.w / 2} fill={p.drip} />;
      })}
      <path d={band(TOP - 1, 10)} fill={p.drip} />

      {/* top */}
      <ellipse cx={CX} cy={TOP} rx={RX + 2} ry={RY + 1} fill={p.frosting} />
      <ellipse cx={CX - 26} cy={TOP - 6} rx={58} ry={9} fill="#fff" opacity="0.18" />
      <ellipse cx={CX} cy={TOP} rx={RX + 2} ry={RY + 1} fill="none" stroke={p.frostingShade} strokeWidth="2" />

      {/* toppings */}
      {items.map((t, i) => (
        <ToppingShape key={i} kind={p.topping} {...t} a={p.accent} b={p.accent2} f={p.frosting} s={p.frostingShade} />
      ))}
      {p.topping !== "rosettes" && p.topping !== "cherries" && (
        <g>
          <circle cx={CX} cy={TOP - 6} r={13} fill={p.frosting} stroke={p.frostingShade} strokeWidth="2" />
          <circle cx={CX} cy={TOP - 9} r={6} fill={p.accent} />
          <circle cx={CX - 2} cy={TOP - 11} r={2} fill="#fff" opacity="0.6" />
        </g>
      )}

      {/* body highlight */}
      <rect x={CX - RX + 12} y={TOP + 20} width="7" height={BOTTOM - TOP - 40} rx="3.5" fill="#fff" opacity="0.14" />
    </svg>
  );
}

function ToppingShape({
  kind,
  x,
  y,
  r,
  rot,
  a,
  b,
  f,
  s,
}: {
  kind: Topping;
  x: number;
  y: number;
  r: number;
  rot: number;
  a: string;
  b: string;
  f: string;
  s: string;
}) {
  switch (kind) {
    case "cherries":
      return (
        <g>
          <circle cx={x} cy={y + 2} r={r + 3} fill={f} stroke={s} strokeWidth="1.5" />
          <path d={`M${x},${y - 4} q4,-14 12,-16`} stroke="#4a6634" strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx={x} cy={y - 3} r={r} fill={a} />
          <circle cx={x - r / 3} cy={y - 3 - r / 3} r={r / 3.5} fill="#fff" opacity="0.6" />
        </g>
      );
    case "berries":
      return (
        <g>
          <path d={`M${x - r},${y} q${r},${-r * 2.4} ${r * 2},0 q${-r},${r * 1.2} ${-r * 2},0Z`} fill={a} />
          <path d={`M${x - r * 0.6},${y - r * 1.2} l${r * 0.6},${-r * 0.5} l${r * 0.6},${r * 0.5}`} stroke={b} strokeWidth="2" fill="none" />
          <circle cx={x - r / 3} cy={y - r / 2} r="1" fill="#fff" opacity="0.7" />
          <circle cx={x + r / 3} cy={y - r / 3} r="1" fill="#fff" opacity="0.7" />
        </g>
      );
    case "crumbs":
      return (
        <g transform={`rotate(${rot} ${x} ${y})`}>
          <rect x={x - r / 2} y={y - r / 2} width={r} height={r * 0.8} rx="2" fill={a} />
          <rect x={x + r / 2} y={y} width={r * 0.6} height={r * 0.5} rx="1.5" fill={b} />
        </g>
      );
    case "cubes":
      return (
        <g transform={`rotate(${rot / 4} ${x} ${y})`}>
          <rect x={x - r / 1.5} y={y - r} width={r * 1.4} height={r * 1.4} rx="3" fill={a} />
          <rect x={x - r / 1.5} y={y - r} width={r * 1.4} height={r * 0.45} rx="2" fill="#fff" opacity="0.3" />
          <rect x={x + r / 2} y={y - r / 3} width={r * 0.4} height={r} rx="1" fill={b} opacity="0.6" />
        </g>
      );
    case "shavings":
      return (
        <g transform={`rotate(${rot} ${x} ${y})`}>
          <path d={`M${x - r},${y} q${r},${-r} ${r * 2},0`} stroke={b} strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <circle cx={x + r * 0.2} cy={y + 3} r={r / 2.2} fill={a} />
        </g>
      );
    case "petals":
      return (
        <g>
          <ellipse cx={x} cy={y} rx={r * 0.9} ry={r * 0.45} fill={a} opacity="0.85" transform={`rotate(${rot} ${x} ${y})`} />
          <rect x={x + r * 0.8} y={y + 1} width="4" height="3" rx="1" fill={b} />
          <rect x={x - r * 1.2} y={y + 2} width="3.5" height="3" rx="1" fill={b} />
        </g>
      );
    case "rosettes":
      return (
        <g>
          <circle cx={x} cy={y} r={r + 1} fill={f} stroke={s} strokeWidth="2" />
          <path d={`M${x - r / 2},${y} a${r / 2},${r / 2} 0 1 1 ${r / 2},${r / 2}`} stroke={s} strokeWidth="1.5" fill="none" />
          <ellipse cx={x + 2} cy={y - r / 2} rx={r / 2.6} ry={r / 4} fill={a} />
        </g>
      );
    case "slices":
      return (
        <g transform={`rotate(${rot / 3} ${x} ${y})`}>
          <path d={`M${x - r},${y} a${r},${r} 0 0 1 ${r * 2},0 Z`} fill={a} />
          <path d={`M${x - r + 2},${y - 1} a${r - 2},${r - 2} 0 0 1 ${r * 2 - 4},0 Z`} fill="#fff7c2" />
          <path d={`M${x},${y - 1} l0,${-r + 3} M${x},${y - 1} l${r * 0.6},${-r * 0.6} M${x},${y - 1} l${-r * 0.6},${-r * 0.6}`} stroke={a} strokeWidth="1" />
        </g>
      );
    case "sprinkles":
    default:
      return (
        <g transform={`rotate(${rot} ${x} ${y})`}>
          <rect x={x - 5} y={y - 1.5} width="10" height="3" rx="1.5" fill={a} />
          <rect x={x + 4} y={y + 3} width="8" height="3" rx="1.5" fill={b} transform={`rotate(70 ${x + 8} ${y + 4})`} />
        </g>
      );
  }
}
