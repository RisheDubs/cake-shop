"use client";

import type { PaymentSession } from "./api";

/**
 * Opens Cashfree checkout for a sandbox/production payment session. The page navigates away
 * (redirectTarget "_self"); Cashfree sends the customer back to <site>/order?id=<orderId>
 * (the return_url is set by the API when it creates the session).
 * For `fake` sessions the caller shows a "Simulate payment" button instead.
 */
export async function openCashfreeCheckout(payment: PaymentSession): Promise<void> {
  if (payment.environment === "fake") throw new Error("Fake payments are simulated, not opened in Cashfree.");
  const { load } = await import("@cashfreepayments/cashfree-js");
  const cashfree = await load({ mode: payment.environment === "production" ? "production" : "sandbox" });
  if (!cashfree) throw new Error("Couldn't load the payment page. Please try again.");
  const result = await cashfree.checkout({ paymentSessionId: payment.sessionId, redirectTarget: "_self" });
  if (result?.error) throw new Error(result.error.message || "Payment could not be started.");
}
