"use client";

// The cart lives in localStorage. Prices stored here are for display only:
// the cart page refreshes them with GET /v1/cakes/{id}/quote, and the server
// re-prices everything when the order is created (the client never sends a price).

import { createPersistentStore } from "./store";

export const MAX_ITEMS = 10; // contract: 1–10 items per order
export const MAX_QTY = 20; // contract: quantity 1–20
export const MAX_MESSAGE = 40; // contract: messageOnCake ≤ 40 chars

export interface CartItem {
  key: string; // cakeId|sizeId|message, so identical lines merge
  cakeId: string;
  cakeName: string;
  sizeId: string;
  sizeLabel: string;
  quantity: number;
  messageOnCake: string;
  unitPricePaise: number; // last known, display only
  imageUrl?: string;
}

export interface PreferredDelivery {
  date: string;
  slotId?: string;
}

const cartStore = createPersistentStore<CartItem[]>("cakeshop.cart", []);
const deliveryStore = createPersistentStore<PreferredDelivery | null>("cakeshop.preferredDelivery", null);
// The order created from the current cart; once it is paid the cart is emptied.
const pendingOrderStore = createPersistentStore<string | null>("cakeshop.cartOrderId", null);

export const useCart = () => cartStore.use();
export const getCart = () => cartStore.get();
export const usePreferredDelivery = () => deliveryStore.use();
export const getPreferredDelivery = () => deliveryStore.get();

function lineKey(cakeId: string, sizeId: string, message: string) {
  return `${cakeId}|${sizeId}|${message.trim()}`;
}

export type AddResult = { ok: true } | { ok: false; reason: string };

export function addToCart(item: Omit<CartItem, "key">): AddResult {
  const message = item.messageOnCake.trim().slice(0, MAX_MESSAGE);
  const key = lineKey(item.cakeId, item.sizeId, message);
  const items = cartStore.get();
  const existing = items.find((i) => i.key === key);
  if (!existing && items.length >= MAX_ITEMS) {
    return { ok: false, reason: `An order can have at most ${MAX_ITEMS} different cakes.` };
  }
  cartStore.set((prev) => {
    if (existing) {
      return prev.map((i) =>
        i.key === key
          ? { ...i, quantity: Math.min(MAX_QTY, i.quantity + item.quantity), unitPricePaise: item.unitPricePaise }
          : i,
      );
    }
    return [...prev, { ...item, messageOnCake: message, quantity: clampQty(item.quantity), key }];
  });
  return { ok: true };
}

export function setQuantity(key: string, quantity: number) {
  cartStore.set((prev) => prev.map((i) => (i.key === key ? { ...i, quantity: clampQty(quantity) } : i)));
}

export function setUnitPrice(key: string, unitPricePaise: number) {
  cartStore.set((prev) => {
    const cur = prev.find((i) => i.key === key);
    if (!cur || cur.unitPricePaise === unitPricePaise) return prev;
    return prev.map((i) => (i.key === key ? { ...i, unitPricePaise } : i));
  });
}

export function removeFromCart(key: string) {
  cartStore.set((prev) => prev.filter((i) => i.key !== key));
}

export function clearCart() {
  cartStore.set([]);
  pendingOrderStore.set(null);
}

export function cartCount(items: CartItem[]): number {
  return items.reduce((n, i) => n + i.quantity, 0);
}

export function cartSubtotalPaise(items: CartItem[]): number {
  return items.reduce((n, i) => n + i.unitPricePaise * i.quantity, 0);
}

export function setPreferredDelivery(d: PreferredDelivery | null) {
  deliveryStore.set(d);
}

export function markCartOrder(orderId: string) {
  pendingOrderStore.set(orderId);
}

/** Call when an order is seen as paid: empties the cart if that order came from it. */
export function onOrderPaid(orderId: string) {
  if (pendingOrderStore.get() === orderId) {
    cartStore.set([]);
    pendingOrderStore.set(null);
    deliveryStore.set(null);
  }
}

function clampQty(q: number) {
  if (!Number.isFinite(q)) return 1;
  return Math.max(1, Math.min(MAX_QTY, Math.round(q)));
}
