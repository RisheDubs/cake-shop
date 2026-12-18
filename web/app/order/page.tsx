import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/ui/bits";
import OrderView from "./OrderView";

export const metadata: Metadata = { title: "Your order" };

// /order/?id=<orderId> — also Cashfree's return_url.
export default function OrderPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <OrderView />
    </Suspense>
  );
}
