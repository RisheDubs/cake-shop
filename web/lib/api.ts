// Typed client for the Cake Shop Go API (docs/architecture/api-contract.md, v1).
// Rules: money is integer paise; the client never sends a price; errors come back as
// { error: { code, message } } and are thrown as ApiError.

import { API_URL } from "./config";
import { getToken } from "./auth";

// ---------- Shapes ----------

export interface Money {
  amount: number; // integer paise, 85000 = ₹850
  currency: "INR" | string;
}

export interface CakeSize {
  id: string;
  label: string;
  serves: number;
  price: Money;
}

export interface Cake {
  id: string;
  name: string;
  description: string;
  occasions: string[] | null;
  tags: string[] | null;
  ingredients: string[] | null;
  allergens: string[] | null;
  sizes: CakeSize[];
  imageUrl: string;
  leadTimeHours: number;
  available: boolean;
}

export interface Quote {
  cakeId: string;
  cakeName: string;
  size: CakeSize;
  quantity: number;
  total: Money;
}

export type SlotReason = "" | "full" | "too_soon" | "blocked" | "past";

export interface Slot {
  id: string;
  label: string;
  start: string; // HH:MM IST
  end: string;
  remaining: number;
  available: boolean;
  reason: SlotReason | string;
}

export interface SlotsResponse {
  date: string;
  blocked: boolean;
  slots: Slot[];
}

export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "baking"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "refunded";

export const ORDER_STATUSES: OrderStatus[] = [
  "pending_payment",
  "paid",
  "baking",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "refunded",
];

export interface OrderItem {
  cakeId: string;
  cakeName: string;
  sizeId: string;
  sizeLabel: string;
  unitPrice: Money;
  quantity: number;
  lineTotal: Money;
  messageOnCake?: string;
}

export interface Address {
  line1: string;
  line2?: string;
  city: string;
  pincode: string;
}

export interface Order {
  id: string;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: Money;
  deliveryFee: Money;
  total: Money;
  delivery: { date: string; slotId: string; slotLabel?: string };
  customer: { name: string; phone: string; email?: string };
  address: Address;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateOrderItem {
  cakeId: string;
  sizeId: string;
  quantity: number;
  messageOnCake?: string;
}

export interface CreateOrderRequest {
  items: CreateOrderItem[];
  delivery: { date: string; slotId: string };
  customer: { name: string; phone: string };
  address: Address;
  notes?: string;
}

export type PaymentEnvironment = "sandbox" | "production" | "fake";

export interface PaymentSession {
  provider: "cashfree" | string;
  environment: PaymentEnvironment;
  sessionId: string;
  orderRef?: string;
}

export interface CreateOrderResponse {
  order: Order;
  payment: PaymentSession;
}

export interface Me {
  id: string;
  email: string;
  isAdmin: boolean;
}

export interface ChatSuggestion {
  cakeId: string;
  sizeId: string;
  quantity: number;
  date?: string;
  slotId?: string;
  messageOnCake?: string;
  total: Money;
}

export interface ChatResponse {
  sessionId: string;
  reply: string;
  suggestions: ChatSuggestion[] | null;
}

/** Admin view of a slot. The contract only says "booked/capacity/blocked"; extra fields are optional. */
export interface AdminSlot {
  id: string;
  label: string;
  start?: string;
  end?: string;
  capacity: number;
  booked: number;
  blocked?: boolean;
  remaining?: number;
}

export interface AdminSlotsResponse {
  date: string;
  blocked: boolean;
  capacity?: number;
  slots: AdminSlot[];
}

export interface ImageUploadUrlResponse {
  uploadUrl: string;
  imageUrl: string;
}

// ---------- Errors ----------

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** A message that is safe and useful to show a customer. */
export function errorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (err instanceof ApiError) {
    if (err.code === "network") return "We couldn't reach the bakery. Check your connection and try again.";
    if (err.code === "rate_limited") return "Too many requests. Please wait a moment and try again.";
    return err.message || fallback;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

// ---------- Transport ----------

type AuthLevel = "none" | "optional" | "required";

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | undefined | null>;
  body?: unknown;
  auth?: AuthLevel;
  signal?: AbortSignal;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = "GET", query, body, auth = "none", signal } = opts;

  const url = new URL(API_URL + path);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
    }
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  if (auth !== "none") {
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    else if (auth === "required") throw new ApiError(401, "unauthorized", "Please sign in first.");
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      cache: "no-store",
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "network", "Network error");
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = undefined;
    }
  }

  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string } } | undefined)?.error;
    throw new ApiError(res.status, err?.code || statusCode(res.status), err?.message || res.statusText || "Request failed");
  }
  return data as T;
}

function statusCode(status: number): string {
  switch (status) {
    case 400: return "bad_request";
    case 401: return "unauthorized";
    case 403: return "forbidden";
    case 404: return "not_found";
    case 409: return "conflict";
    case 429: return "rate_limited";
    case 503: return "not_configured";
    default: return "internal";
  }
}

const enc = encodeURIComponent;

// ---------- Public ----------

export async function listCakes(filter: { occasion?: string; tag?: string } = {}, signal?: AbortSignal): Promise<Cake[]> {
  const r = await request<{ cakes: Cake[] | null }>("/v1/cakes", { query: filter, signal });
  return r.cakes ?? [];
}

export function getCake(id: string, signal?: AbortSignal): Promise<Cake> {
  return request<Cake>(`/v1/cakes/${enc(id)}`, { signal });
}

export function getQuote(cakeId: string, sizeId: string, qty: number, signal?: AbortSignal): Promise<Quote> {
  return request<Quote>(`/v1/cakes/${enc(cakeId)}/quote`, { query: { size: sizeId, qty }, signal });
}

export function getSlots(date: string, cakeIds: string[] = [], signal?: AbortSignal): Promise<SlotsResponse> {
  return request<SlotsResponse>("/v1/slots", {
    query: { date, cake: cakeIds.length ? Array.from(new Set(cakeIds)).join(",") : undefined },
    signal,
  });
}

export function sendChat(message: string, sessionId?: string): Promise<ChatResponse> {
  return request<ChatResponse>("/v1/chat", {
    method: "POST",
    body: sessionId ? { sessionId, message } : { message },
    auth: "optional",
  });
}

// ---------- Customer ----------

export function createOrder(body: CreateOrderRequest): Promise<CreateOrderResponse> {
  return request<CreateOrderResponse>("/v1/orders", { method: "POST", body, auth: "required" });
}

export function getOrder(id: string, signal?: AbortSignal): Promise<Order> {
  return request<Order>(`/v1/orders/${enc(id)}`, { auth: "required", signal });
}

/** New payment session for an unpaid order. Assumed to return { payment } (optionally with order). */
export async function payOrder(id: string): Promise<{ order?: Order; payment: PaymentSession }> {
  const r = await request<{ order?: Order; payment?: PaymentSession } & Partial<PaymentSession>>(
    `/v1/orders/${enc(id)}/pay`,
    { method: "POST", auth: "required" },
  );
  // Accept either { payment: {...} } or a bare payment object.
  const payment = r.payment ?? (r.sessionId !== undefined ? (r as PaymentSession) : undefined);
  if (!payment) throw new ApiError(500, "internal", "The server did not return a payment session.");
  return { order: r.order, payment };
}

export async function cancelOrder(id: string): Promise<void> {
  await request<unknown>(`/v1/orders/${enc(id)}/cancel`, { method: "POST", auth: "required" });
}

export async function myOrders(signal?: AbortSignal): Promise<Order[]> {
  const r = await request<{ orders: Order[] | null }>("/v1/me/orders", { auth: "required", signal });
  return r.orders ?? [];
}

export function getMe(signal?: AbortSignal): Promise<Me> {
  return request<Me>("/v1/me", { auth: "required", signal });
}

/** Local / fake payments only (PAYMENTS_MODE=fake). */
export async function simulatePayment(id: string): Promise<void> {
  await request<unknown>(`/v1/dev/orders/${enc(id)}/simulate-payment`, { method: "POST", auth: "required" });
}

// ---------- Admin ----------

export async function adminListCakes(signal?: AbortSignal): Promise<Cake[]> {
  const r = await request<{ cakes: Cake[] | null }>("/v1/admin/cakes", { auth: "required", signal });
  return r.cakes ?? [];
}

export async function adminSaveCake(cake: Cake): Promise<void> {
  await request<unknown>(`/v1/admin/cakes/${enc(cake.id)}`, { method: "PUT", body: cake, auth: "required" });
}

export async function adminDeleteCake(id: string): Promise<void> {
  await request<unknown>(`/v1/admin/cakes/${enc(id)}`, { method: "DELETE", auth: "required" });
}

export function adminImageUploadUrl(id: string, contentType: string): Promise<ImageUploadUrlResponse> {
  return request<ImageUploadUrlResponse>(`/v1/admin/cakes/${enc(id)}/image-upload-url`, {
    method: "POST",
    body: { contentType },
    auth: "required",
  });
}

/** PUT the file straight to S3 with the pre-signed URL (no auth header). */
export async function uploadToSignedUrl(uploadUrl: string, file: File): Promise<void> {
  let res: Response;
  try {
    res = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  } catch {
    throw new ApiError(0, "network", "Upload failed: could not reach the image store.");
  }
  if (!res.ok) throw new ApiError(res.status, "upload_failed", `Upload failed (${res.status}).`);
}

export async function adminListOrders(date: string, signal?: AbortSignal): Promise<Order[]> {
  const r = await request<{ orders: Order[] | null }>("/v1/admin/orders", { query: { date }, auth: "required", signal });
  return r.orders ?? [];
}

export async function adminSetOrderStatus(id: string, status: OrderStatus): Promise<void> {
  await request<unknown>(`/v1/admin/orders/${enc(id)}`, { method: "PATCH", body: { status }, auth: "required" });
}

export function adminGetSlots(date: string, signal?: AbortSignal): Promise<AdminSlotsResponse> {
  return request<AdminSlotsResponse>(`/v1/admin/slots/${enc(date)}`, { auth: "required", signal });
}

export async function adminUpdateSlots(date: string, body: { blocked: boolean } | { capacity: number }): Promise<void> {
  await request<unknown>(`/v1/admin/slots/${enc(date)}`, { method: "PUT", body, auth: "required" });
}
