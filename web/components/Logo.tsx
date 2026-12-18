import { SHOP_NAME } from "@/lib/config";

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <circle cx="20" cy="20" r="20" fill="var(--raspberry)" />
      <path d="M10 22h20v7a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2v-7Z" fill="var(--cream)" />
      <path d="M10 22c0-4 4.5-7 10-7s10 3 10 7c-1.5 1.5-3 1.5-4.2 0-1.3 1.6-2.8 1.6-4 0-1.3 1.6-2.8 1.6-4 0-1.3 1.6-2.8 1.6-4 0-.7 1-1.4 1.3-3.8 0Z" fill="var(--rose)" />
      <circle cx="20" cy="12" r="2.6" fill="var(--cream)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="whitespace-nowrap font-display text-lg font-semibold tracking-tight text-cocoa sm:text-xl">{SHOP_NAME}</span>
    </span>
  );
}
