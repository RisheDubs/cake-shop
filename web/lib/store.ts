"use client";

// Tiny external store backed by localStorage/sessionStorage, read with useSyncExternalStore.
// The server render (static export) always sees `initial`; the browser swaps in the stored value
// right after hydration, so there is no hydration mismatch.

import { useSyncExternalStore } from "react";

export interface PersistentStore<T> {
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  subscribe(listener: () => void): () => void;
  use(): T;
}

export function createPersistentStore<T>(
  key: string,
  initial: T,
  kind: "local" | "session" = "local",
): PersistentStore<T> {
  let value: T = initial;
  let loaded = false;
  const listeners = new Set<() => void>();

  const storage = (): Storage | null => {
    if (typeof window === "undefined") return null;
    try {
      return kind === "local" ? window.localStorage : window.sessionStorage;
    } catch {
      return null;
    }
  };

  const load = () => {
    if (loaded || typeof window === "undefined") return;
    loaded = true;
    const raw = storage()?.getItem(key);
    if (raw) {
      try {
        value = JSON.parse(raw) as T;
      } catch {
        value = initial;
      }
    }
  };

  const emit = () => listeners.forEach((l) => l());

  const get = () => {
    load();
    return value;
  };

  const set: PersistentStore<T>["set"] = (next) => {
    load();
    value = typeof next === "function" ? (next as (p: T) => T)(value) : next;
    try {
      if (value === undefined || value === null) storage()?.removeItem(key);
      else storage()?.setItem(key, JSON.stringify(value));
    } catch {
      // Storage full or blocked (private mode): keep the in-memory value.
    }
    emit();
  };

  const onStorage = (e: StorageEvent) => {
    if (e.key !== key) return;
    try {
      value = e.newValue ? (JSON.parse(e.newValue) as T) : initial;
    } catch {
      value = initial;
    }
    emit();
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1 && typeof window !== "undefined" && kind === "local") {
      window.addEventListener("storage", onStorage);
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && typeof window !== "undefined") {
        window.removeEventListener("storage", onStorage);
      }
    };
  };

  return {
    get,
    set,
    subscribe,
    use: () => useSyncExternalStore(subscribe, get, () => initial),
  };
}

/** True after hydration; false during the static/server render. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

function noopSubscribe() {
  return () => {};
}
