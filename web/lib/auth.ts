"use client";

// Sign-in for customers and the owner.
//
// NEXT_PUBLIC_AUTH_MODE=dev     -> no password; the "token" is `dev:<email>` or `dev:<email>:admin`
//                                  (the Go API accepts it only with APP_ENV=local, AUTH_MODE=dev).
// NEXT_PUBLIC_AUTH_MODE=cognito -> Cognito user pool (email as username, SRP sign-in). We send the
//                                  ID token; amazon-cognito-identity-js refreshes it automatically.

import { useSyncExternalStore } from "react";
import type { CognitoAuth } from "amazon-cognito-identity-js";
import { AUTH_MODE, COGNITO_CLIENT_ID, COGNITO_REGION, COGNITO_USER_POOL_ID } from "./config";
import { createPersistentStore, useHydrated } from "./store";

export type AuthStatus = "loading" | "signedOut" | "signedIn";

export interface AuthState {
  status: AuthStatus;
  email: string | null;
}

const LOADING: AuthState = { status: "loading", email: null };
const SIGNED_OUT: AuthState = { status: "signedOut", email: null };

// ---------------- dev mode ----------------

interface DevSession {
  email: string;
  admin: boolean;
}

const devStore = createPersistentStore<DevSession | null>("cakeshop.devAuth", null);

export function devSignIn(email: string, admin: boolean) {
  devStore.set({ email: email.trim().toLowerCase(), admin });
}

// ---------------- cognito mode ----------------

let cognitoState: AuthState = LOADING;
const cognitoListeners = new Set<() => void>();
let cognitoInit: Promise<void> | null = null;
let authPromise: Promise<CognitoAuth> | null = null;

function setCognitoState(next: AuthState) {
  cognitoState = next;
  cognitoListeners.forEach((l) => l());
}

function cognito(): Promise<CognitoAuth> {
  if (!authPromise) {
    authPromise = import("amazon-cognito-identity-js").then(({ CognitoAuth }) => {
      if (!COGNITO_USER_POOL_ID || !COGNITO_CLIENT_ID) {
        throw new Error(
          "Sign-in is not configured: set NEXT_PUBLIC_COGNITO_USER_POOL_ID and NEXT_PUBLIC_COGNITO_CLIENT_ID.",
        );
      }
      const auth = new CognitoAuth({
        userPoolId: COGNITO_USER_POOL_ID,
        clientId: COGNITO_CLIENT_ID,
        region: COGNITO_REGION,
      });
      auth.listen((payload) => {
        if (payload.event === "signedOut") setCognitoState(SIGNED_OUT);
        if (payload.event === "signedIn" || payload.event === "tokenRefresh") void refreshCognitoState(auth);
        if (payload.event === "tokenRefresh_failure") void refreshCognitoState(auth);
      });
      return auth;
    });
    authPromise.catch(() => {
      authPromise = null;
    });
  }
  return authPromise;
}

async function refreshCognitoState(auth?: CognitoAuth) {
  try {
    const a = auth ?? (await cognito());
    const { tokens } = await a.fetchAuthSession();
    const id = tokens?.idToken;
    if (!id) {
      setCognitoState(SIGNED_OUT);
      return;
    }
    const email = typeof id.payload.email === "string" ? id.payload.email : null;
    setCognitoState({ status: "signedIn", email });
  } catch {
    setCognitoState(SIGNED_OUT);
  }
}

function subscribeCognito(listener: () => void) {
  cognitoListeners.add(listener);
  if (AUTH_MODE === "cognito" && !cognitoInit) cognitoInit = refreshCognitoState();
  return () => {
    cognitoListeners.delete(listener);
  };
}

/** Friendlier text for Cognito errors. */
export function authErrorMessage(err: unknown): string {
  const name = (err as { name?: string } | null)?.name ?? "";
  const msg = err instanceof Error ? err.message : "";
  switch (name) {
    case "NotAuthorizedException":
      return "Incorrect email or password.";
    case "UserNotFoundException":
      return "No account with that email. Create one instead?";
    case "UsernameExistsException":
      return "An account with this email already exists. Sign in instead.";
    case "CodeMismatchException":
      return "That code is not right. Check the email and try again.";
    case "ExpiredCodeException":
      return "That code has expired. Send a new one.";
    case "InvalidPasswordException":
      return "Password must be at least 8 characters and include a number.";
    case "TooManyRequestsException":
    case "LimitExceededException":
      return "Too many attempts. Please wait a few minutes.";
    case "NetworkError":
    case "RequestTimeoutError":
      return "Couldn't reach the sign-in service. Check your connection.";
    default:
      return msg || "Sign-in failed. Please try again.";
  }
}

export type SignInResult =
  | { done: true }
  | { done: false; step: "NEW_PASSWORD" | "CONFIRM_SIGN_UP" | "RESET_PASSWORD" | "UNSUPPORTED"; detail?: string };

export async function cognitoSignIn(email: string, password: string): Promise<SignInResult> {
  const auth = await cognito();
  // Clear any half-finished or stale session first.
  try {
    const current = await auth.fetchAuthSession();
    if (current.tokens) await auth.signOut();
  } catch {
    /* ignore */
  }
  const out = await auth.signIn({ username: email.trim().toLowerCase(), password });
  return afterSignInStep(out);
}

function afterSignInStep(out: { isSignedIn: boolean; nextStep: { signInStep: string } }): SignInResult {
  if (out.isSignedIn) {
    void refreshCognitoState();
    return { done: true };
  }
  switch (out.nextStep.signInStep) {
    case "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED":
      return { done: false, step: "NEW_PASSWORD" };
    case "CONFIRM_SIGN_UP":
      return { done: false, step: "CONFIRM_SIGN_UP" };
    case "RESET_PASSWORD":
      return { done: false, step: "RESET_PASSWORD" };
    default:
      return { done: false, step: "UNSUPPORTED", detail: out.nextStep.signInStep };
  }
}

export async function cognitoCompleteNewPassword(newPassword: string): Promise<SignInResult> {
  const auth = await cognito();
  const out = await auth.confirmSignIn({ challengeResponse: newPassword });
  return afterSignInStep(out);
}

export async function cognitoSignUp(email: string, password: string): Promise<{ needsConfirmation: boolean }> {
  const auth = await cognito();
  const username = email.trim().toLowerCase();
  const out = await auth.signUp({ username, password, options: { userAttributes: { email: username } } });
  return { needsConfirmation: out.nextStep.signUpStep === "CONFIRM_SIGN_UP" };
}

export async function cognitoConfirmSignUp(email: string, code: string): Promise<void> {
  const auth = await cognito();
  await auth.confirmSignUp({ username: email.trim().toLowerCase(), confirmationCode: code.trim() });
}

export async function cognitoResendCode(email: string): Promise<void> {
  const auth = await cognito();
  await auth.resendSignUpCode({ username: email.trim().toLowerCase() });
}

export async function cognitoResetPassword(email: string): Promise<void> {
  const auth = await cognito();
  await auth.resetPassword({ username: email.trim().toLowerCase() });
}

export async function cognitoConfirmResetPassword(email: string, code: string, newPassword: string): Promise<void> {
  const auth = await cognito();
  await auth.confirmResetPassword({
    username: email.trim().toLowerCase(),
    confirmationCode: code.trim(),
    newPassword,
  });
}

// ---------------- shared ----------------

/** The bearer token for the API, or null when signed out. Refreshes Cognito tokens when needed. */
export async function getToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (AUTH_MODE === "dev") {
    const s = devStore.get();
    if (!s) return null;
    return s.admin ? `dev:${s.email}:admin` : `dev:${s.email}`;
  }
  try {
    const auth = await cognito();
    const { tokens } = await auth.fetchAuthSession();
    return tokens?.idToken?.toString() ?? null;
  } catch {
    return null;
  }
}

export async function signOut(): Promise<void> {
  if (AUTH_MODE === "dev") {
    devStore.set(null);
    return;
  }
  try {
    const auth = await cognito();
    await auth.signOut();
  } finally {
    setCognitoState(SIGNED_OUT);
  }
}

export function useAuth(): AuthState {
  const hydrated = useHydrated();
  const dev = devStore.use();
  const cog = useSyncExternalStore(
    subscribeCognito,
    () => cognitoState,
    () => LOADING,
  );
  if (AUTH_MODE === "cognito") return cog;
  if (!hydrated) return LOADING;
  return dev ? { status: "signedIn", email: dev.email } : SIGNED_OUT;
}

/** Only allow same-site relative redirects after sign-in. */
export function safeNext(next: string | null | undefined, fallback = "/account"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next;
}
