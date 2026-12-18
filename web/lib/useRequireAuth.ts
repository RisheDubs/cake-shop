"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth, type AuthState } from "./auth";
import { accountHref } from "./routes";

/** Redirects to /account?next=<path> when signed out. Returns the auth state. */
export function useRequireAuth(next: string): AuthState {
  const auth = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (auth.status === "signedOut") router.replace(accountHref(next));
  }, [auth.status, next, router]);
  return auth;
}
