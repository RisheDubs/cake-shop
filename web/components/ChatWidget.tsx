"use client";

// "Ask the baker": floating button + panel on every page. POST /v1/chat with { sessionId, message }.
// Replies are rendered as plain text (React escapes it; line breaks kept with whitespace-pre-line).
// Each suggestion is a draft order with a real server price, shown as an "Add to cart" card.

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { ApiError, sendChat, type ChatSuggestion } from "@/lib/api";
import { getCakeCached } from "@/lib/cakeCache";
import { addToCart, setPreferredDelivery } from "@/lib/cart";
import { formatDate, formatMoney, slotIdLabel } from "@/lib/format";
import { createPersistentStore } from "@/lib/store";
import { showToast } from "@/lib/toast";
import { useApi } from "@/lib/useApi";
import CakeArt from "./CakeArt";

interface ChatMessage {
  id: string;
  role: "user" | "baker" | "system";
  text: string;
  suggestions?: ChatSuggestion[];
}

interface ChatState {
  sessionId?: string;
  messages: ChatMessage[];
}

const chatStore = createPersistentStore<ChatState>("cakeshop.chat", { messages: [] }, "session");

const WELCOME =
  "Hi! I'm the baker's assistant. Tell me the occasion, how many people, the day you need it and any allergies, and I'll suggest a cake with the real price and delivery slots.";

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const chat = chatStore.use();
  const panelId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const send = async (text: string) => {
    const message = text.trim().slice(0, 500);
    if (!message || pending) return;
    const userMsg: ChatMessage = { id: crypto.randomUUID(), role: "user", text: message };
    chatStore.set((s) => ({ ...s, messages: [...s.messages, userMsg] }));
    setInput("");
    setPending(true);
    try {
      const res = await sendChat(message, chatStore.get().sessionId);
      chatStore.set((s) => ({
        sessionId: res.sessionId || s.sessionId,
        messages: [
          ...s.messages,
          { id: crypto.randomUUID(), role: "baker", text: res.reply, suggestions: res.suggestions ?? [] },
        ],
      }));
    } catch (err) {
      chatStore.set((s) => ({
        ...s,
        messages: [...s.messages, { id: crypto.randomUUID(), role: "system", text: chatErrorText(err) }],
      }));
    } finally {
      setPending(false);
    }
  };

  // Other parts of the site can open the chat (and ask a first question).
  const onOpenRequest = useEffectEvent((message?: string) => {
    setOpen(true);
    if (message) void send(message);
  });
  useEffect(() => {
    const onOpen = (e: Event) => onOpenRequest((e as CustomEvent<{ message?: string }>).detail?.message);
    window.addEventListener("cakeshop:open-chat", onOpen);
    return () => window.removeEventListener("cakeshop:open-chat", onOpen);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.messages.length, pending, open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const reset = () => chatStore.set({ messages: [] });

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? close() : setOpen(true))}
        className={`fixed bottom-4 right-4 z-50 inline-flex items-center gap-2.5 rounded-full bg-raspberry py-3 pl-3 pr-3 text-sm font-semibold text-white shadow-lift transition hover:bg-raspberry-dark sm:bottom-6 sm:right-6 sm:pr-5 ${
          open ? "max-sm:hidden" : ""
        }`}
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15" aria-hidden="true">
          {open ? (
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
              <path d="M4 5h16v11H9l-5 4V5Z" />
              <path d="M8 10h.01M12 10h.01M16 10h.01" strokeLinecap="round" strokeWidth="2.6" />
            </svg>
          )}
        </span>
        <span className="hidden sm:inline">{open ? "Close" : "Ask the baker"}</span>
        <span className="sr-only sm:hidden">{open ? "Close chat" : "Ask the baker"}</span>
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Ask the baker"
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
          }}
          className="animate-rise fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col overflow-hidden rounded-t-3xl border border-line bg-ivory shadow-lift sm:inset-x-auto sm:bottom-24 sm:right-6 sm:h-[min(640px,calc(100dvh-8rem))] sm:w-[400px] sm:rounded-3xl"
        >
          <div className="flex items-center gap-3 border-b border-line bg-cocoa px-5 py-4 text-cream">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-rose text-cocoa" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
                <path d="M7 9a5 5 0 0 1 10 0 3 3 0 0 1 0 6H7a3 3 0 0 1 0-6Zm1 7h8v3a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-3Z" />
              </svg>
            </span>
            <div className="flex-1">
              <p className="font-display text-lg font-semibold leading-tight">Ask the baker</p>
              <p className="text-xs text-cream/75">Real menu, real prices, real slots</p>
            </div>
            {chat.messages.length > 0 && (
              <button type="button" onClick={reset} className="rounded-full px-3 py-1.5 text-xs font-semibold text-cream/85 hover:bg-cream/10 hover:text-cream">
                New chat
              </button>
            )}
            <button type="button" onClick={close} className="rounded-full p-2 text-cream/85 hover:bg-cream/10 hover:text-cream" aria-label="Close chat">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-5" aria-live="polite">
            <Bubble role="baker" text={WELCOME} />
            {chat.messages.map((m) => (
              <div key={m.id} className="space-y-2.5">
                <Bubble role={m.role} text={m.text} />
                {m.suggestions?.map((s, i) => (
                  <SuggestionCard key={i} s={s} />
                ))}
              </div>
            ))}
            {pending && (
              <div className="flex items-center gap-1.5 pl-2" aria-label="The baker is typing">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-cocoa-soft/60" style={{ animationDelay: `${i * 120}ms` }} />
                ))}
              </div>
            )}
          </div>

          <form
            className="flex items-end gap-2 border-t border-line bg-cream p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <label htmlFor={`${panelId}-input`} className="sr-only">
              Your message
            </label>
            <textarea
              id={`${panelId}-input`}
              ref={inputRef}
              rows={1}
              maxLength={500}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              placeholder="e.g. Eggless cake for 12 on Friday"
              className="input max-h-32 min-h-11 resize-none"
            />
            <button type="submit" className="btn-primary h-11 shrink-0 px-4" disabled={pending || !input.trim()} aria-label="Send">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
                <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12 2-12 2z" />
              </svg>
            </button>
          </form>
        </div>
      )}
    </>
  );
}

function Bubble({ role, text }: { role: ChatMessage["role"]; text: string }) {
  if (role === "system") {
    return <p className="mx-2 rounded-2xl bg-warn-bg px-4 py-3 text-sm text-warn">{text}</p>;
  }
  const mine = role === "user";
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <p
        className={`max-w-[85%] whitespace-pre-line break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
          mine ? "rounded-br-md bg-cocoa text-cream" : "rounded-bl-md border border-line bg-white text-cocoa"
        }`}
      >
        <span className="sr-only">{mine ? "You: " : "Baker: "}</span>
        {text}
      </p>
    </div>
  );
}

function SuggestionCard({ s }: { s: ChatSuggestion }) {
  const cake = useApi(`cake:${s.cakeId}`, () => getCakeCached(s.cakeId));
  const name = cake.data?.name ?? prettyId(s.cakeId);
  const size = cake.data?.sizes.find((z) => z.id === s.sizeId);
  const sizeLabel = size?.label ?? s.sizeId;

  const add = () => {
    const qty = Math.max(1, s.quantity || 1);
    const res = addToCart({
      cakeId: s.cakeId,
      cakeName: name,
      sizeId: s.sizeId,
      sizeLabel,
      quantity: qty,
      messageOnCake: s.messageOnCake ?? "",
      unitPricePaise: Math.round(s.total.amount / qty),
      imageUrl: cake.data?.imageUrl,
    });
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    if (s.date) setPreferredDelivery({ date: s.date, slotId: s.slotId || undefined });
    showToast(`${name} added to your cart`, { label: "View cart", href: "/cart/" });
  };

  return (
    <div className="ml-2 flex gap-3 rounded-2xl border border-line bg-white p-3 shadow-soft">
      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl">
        <CakeArt id={s.cakeId} name={name} className="h-full w-full" title="" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-base font-semibold text-cocoa">{name}</p>
        <p className="text-xs text-cocoa-soft">
          {sizeLabel}
          {size ? ` · serves ${size.serves}` : ""} · qty {s.quantity || 1}
        </p>
        {s.date && (
          <p className="text-xs text-cocoa-soft">
            {formatDate(s.date)}
            {s.slotId ? `, ${slotIdLabel(s.slotId)}` : ""}
          </p>
        )}
        {s.messageOnCake && <p className="truncate text-xs italic text-cocoa-soft">&ldquo;{s.messageOnCake}&rdquo;</p>}
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="font-semibold text-cocoa">{formatMoney(s.total)}</span>
          <button type="button" onClick={add} className="btn-primary btn-sm">
            Add to cart
          </button>
        </div>
      </div>
    </div>
  );
}

function chatErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "not_configured" || err.status === 503)
      return "The baker is offline right now. You can still browse the menu and order as usual.";
    if (err.code === "rate_limited") return "Lots of questions right now! Please wait a moment and try again.";
    if (err.code === "network") return "We couldn't reach the bakery. Check your connection and try again.";
    if (err.status === 400 || err.status === 409) return `${err.message} You can start a new chat from the top of this panel.`;
    return err.message || "Something went wrong. Please try again.";
  }
  return "Something went wrong. Please try again.";
}

function prettyId(id: string) {
  return id.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
