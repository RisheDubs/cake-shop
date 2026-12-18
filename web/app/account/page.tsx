import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/ui/bits";
import AccountView from "./AccountView";

export const metadata: Metadata = { title: "Account" };

export default function AccountPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <AccountView />
    </Suspense>
  );
}
