"use client";

import { useSyncExternalStore } from "react";

export interface Toast {
  id: number;
  message: string;
  action?: { label: string; href: string };
}

let current: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

export function showToast(message: string, action?: Toast["action"]) {
  current = { id: Date.now(), message, action };
  listeners.forEach((l) => l());
  clearTimeout(timer);
  timer = setTimeout(dismissToast, 4500);
}

export function dismissToast() {
  current = null;
  listeners.forEach((l) => l());
}

export function useToast(): Toast | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}
