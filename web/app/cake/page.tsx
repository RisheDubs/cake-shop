import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/ui/bits";
import CakeDetail from "./CakeDetail";

export const metadata: Metadata = { title: "Cake" };

// /cake/?id=<cakeId> — query-string page so it works with the static export.
export default function CakePage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <CakeDetail />
    </Suspense>
  );
}
