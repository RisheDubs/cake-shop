// Static export uses query-string pages (no dynamic [id] routes) and trailing slashes.
export const cakeHref = (id: string) => `/cake/?id=${encodeURIComponent(id)}`;
export const orderHref = (id: string) => `/order/?id=${encodeURIComponent(id)}`;
export const accountHref = (next?: string) => (next ? `/account/?next=${encodeURIComponent(next)}` : "/account/");

/** Ask the floating chat widget to open (optionally with a first message). */
export function openChat(message?: string) {
  window.dispatchEvent(new CustomEvent("cakeshop:open-chat", { detail: { message } }));
}
