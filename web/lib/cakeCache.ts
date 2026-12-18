"use client";

import { getCake, type Cake } from "./api";

// Small in-memory cache so the chat widget can show names/sizes for suggested cakes.
const cache = new Map<string, Promise<Cake>>();

export function getCakeCached(id: string): Promise<Cake> {
  let p = cache.get(id);
  if (!p) {
    p = getCake(id);
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}

export function primeCakes(cakes: Cake[]) {
  for (const c of cakes) if (!cache.has(c.id)) cache.set(c.id, Promise.resolve(c));
}
