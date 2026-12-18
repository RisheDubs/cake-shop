"use client";

import Link from "next/link";
import { dismissToast, useToast } from "@/lib/toast";

export default function Toaster() {
  const toast = useToast();
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 top-20 z-[60] flex justify-center px-4">
      {toast && (
        <div
          key={toast.id}
          className="animate-rise pointer-events-auto flex items-center gap-4 rounded-full bg-cocoa py-2.5 pl-5 pr-2.5 text-sm text-cream shadow-lift"
        >
          <span>{toast.message}</span>
          {toast.action && (
            <Link href={toast.action.href} onClick={dismissToast} className="rounded-full bg-cream px-3.5 py-1.5 font-semibold text-cocoa hover:bg-white">
              {toast.action.label}
            </Link>
          )}
          <button type="button" onClick={dismissToast} className="rounded-full px-2 py-1 text-cream/80 hover:text-cream" aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
    </div>
  );
}
