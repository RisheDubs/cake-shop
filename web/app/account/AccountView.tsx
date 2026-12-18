"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { errorMessage, getMe, myOrders } from "@/lib/api";
import {
  authErrorMessage,
  cognitoCompleteNewPassword,
  cognitoConfirmResetPassword,
  cognitoConfirmSignUp,
  cognitoResendCode,
  cognitoResetPassword,
  cognitoSignIn,
  cognitoSignUp,
  devSignIn,
  safeNext,
  signOut,
  useAuth,
  type SignInResult,
} from "@/lib/auth";
import { AUTH_MODE } from "@/lib/config";
import { formatDate, formatMoney } from "@/lib/format";
import { orderHref } from "@/lib/routes";
import { useApi } from "@/lib/useApi";
import { StatusBadge } from "@/components/OrderStatus";
import { ErrorNote, InfoNote, PageHeader, PageLoading, Spinner } from "@/components/ui/bits";
import { LogoMark } from "@/components/Logo";

export default function AccountView() {
  const auth = useAuth();
  const router = useRouter();
  const nextParam = useSearchParams().get("next");
  const next = nextParam ? safeNext(nextParam, "") : "";

  useEffect(() => {
    if (auth.status === "signedIn" && next) router.replace(next);
  }, [auth.status, next, router]);

  if (auth.status === "loading") return <PageLoading />;
  if (auth.status === "signedOut") {
    return (
      <div className="container-page flex flex-1 items-start justify-center py-10 sm:py-16">
        <div className="card w-full max-w-md p-7 sm:p-9">
          <div className="flex flex-col items-center text-center">
            <LogoMark className="h-12 w-12" />
            <h1 className="mt-4 font-display text-3xl font-semibold text-cocoa">Welcome</h1>
            <p className="mt-1 text-sm text-cocoa-soft">
              {next === "/checkout/" ? "Sign in to finish your order." : "Sign in to order and see your past orders."}
            </p>
          </div>
          <div className="mt-7">{AUTH_MODE === "dev" ? <DevSignIn /> : <CognitoSignIn />}</div>
        </div>
      </div>
    );
  }
  if (next) return <PageLoading />;
  return <SignedIn email={auth.email} />;
}

// ---------------- signed in ----------------

function SignedIn({ email }: { email: string | null }) {
  const me = useApi("me", (signal) => getMe(signal));
  const orders = useApi("my-orders", (signal) => myOrders(signal));
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <>
      <PageHeader eyebrow="Your account" title={`Hello${email ? `, ${email.split("@")[0]}` : ""}`}>
        Signed in as <strong className="text-cocoa">{me.data?.email ?? email}</strong>
      </PageHeader>
      <div className="container-page grid gap-8 py-8 lg:grid-cols-[1fr_300px] lg:py-12">
        <section aria-labelledby="orders-title">
          <h2 id="orders-title" className="font-display text-2xl font-semibold text-cocoa">
            My orders
          </h2>
          <div className="mt-4">
            {orders.error ? (
              <ErrorNote>{errorMessage(orders.error)}</ErrorNote>
            ) : !orders.data ? (
              <Spinner label="Loading orders" />
            ) : orders.data.length === 0 ? (
              <div className="card p-8 text-center">
                <p className="font-display text-xl font-semibold">No orders yet</p>
                <p className="mt-1 text-cocoa-soft">Your first cake is a few taps away.</p>
                <Link href="/#menu" className="btn-primary mt-5">
                  Browse the cakes
                </Link>
              </div>
            ) : (
              <ul className="space-y-3">
                {orders.data.map((o) => (
                  <li key={o.id}>
                    <Link
                      href={orderHref(o.id)}
                      className="card flex flex-col gap-2 p-5 transition hover:-translate-y-0.5 hover:shadow-lift sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-semibold text-cocoa">
                          {o.items.map((i) => `${i.cakeName}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`).join(", ")}
                        </p>
                        <p className="text-sm text-cocoa-soft">
                          {formatDate(o.delivery.date, true)}
                          {o.delivery.slotLabel ? `, ${o.delivery.slotLabel}` : ""} · {o.id}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <StatusBadge status={o.status} />
                        <span className="font-semibold tabular-nums text-cocoa">{formatMoney(o.total)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <aside className="space-y-4">
          {me.data?.isAdmin && (
            <Link href="/admin/" className="card block bg-cocoa p-6 text-cream transition hover:shadow-lift">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-rose">Shop owner</p>
              <p className="mt-1 font-display text-2xl font-semibold">Owner dashboard →</p>
              <p className="mt-1 text-sm text-cream/80">Today&rsquo;s orders, delivery slots and the menu.</p>
            </Link>
          )}
          <div className="card p-6">
            <p className="text-sm text-cocoa-soft">Not you?</p>
            <button
              type="button"
              className="btn-ghost mt-3 w-full"
              disabled={signingOut}
              onClick={async () => {
                setSigningOut(true);
                await signOut();
                router.replace("/");
              }}
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </aside>
      </div>
    </>
  );
}

// ---------------- dev sign-in ----------------

function DevSignIn() {
  const [email, setEmail] = useState("");
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
          setError("Enter a valid email address.");
          return;
        }
        devSignIn(email, admin);
      }}
    >
      <InfoNote>
        <strong>Development sign-in.</strong> No password: the API must run with <code>AUTH_MODE=dev</code>.
      </InfoNote>
      <div>
        <label htmlFor="dev-email" className="label">
          Email
        </label>
        <input
          id="dev-email"
          type="email"
          autoComplete="email"
          className="input"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setError(null);
          }}
          aria-invalid={!!error}
          placeholder="asha@example.com"
          required
        />
      </div>
      <label className="flex items-center gap-3 text-sm font-medium text-cocoa">
        <input type="checkbox" checked={admin} onChange={(e) => setAdmin(e.target.checked)} className="h-5 w-5 accent-raspberry" />
        Sign in as shop owner (admin)
      </label>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" className="btn-primary w-full py-3.5">
        Continue
      </button>
    </form>
  );
}

// ---------------- Cognito sign-in / sign-up ----------------

type Mode = "signIn" | "signUp" | "confirm" | "newPassword" | "forgot" | "forgotConfirm";

function CognitoSignIn() {
  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const go = (m: Mode) => {
    setMode(m);
    setError(null);
    setNotice(null);
  };

  const handleResult = (r: SignInResult) => {
    if (r.done) return;
    if (r.step === "NEW_PASSWORD") go("newPassword");
    else if (r.step === "CONFIRM_SIGN_UP") {
      go("confirm");
      void cognitoResendCode(email).catch(() => {});
      setNotice("Your email isn't verified yet. We've sent you a new code.");
    } else if (r.step === "RESET_PASSWORD") {
      go("forgot");
      setNotice("You need to set a new password. We'll email you a code.");
    } else setError(`This sign-in step isn't supported here (${r.detail}).`);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const emailField = (
    <div>
      <label htmlFor="cg-email" className="label">
        Email
      </label>
      <input id="cg-email" type="email" autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
    </div>
  );

  const tabs = (mode === "signIn" || mode === "signUp") && (
    <div className="mb-6 grid grid-cols-2 rounded-full bg-sugar p-1" role="group" aria-label="Sign in or create an account">
      {(["signIn", "signUp"] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => go(m)}
          className={`rounded-full py-2 text-sm font-semibold transition ${mode === m ? "bg-ivory text-cocoa shadow-soft" : "text-cocoa-soft hover:text-cocoa"}`}
        >
          {m === "signIn" ? "Sign in" : "Create account"}
        </button>
      ))}
    </div>
  );

  return (
    <div>
      {tabs}
      {notice && <InfoNote className="mb-4">{notice}</InfoNote>}

      {mode === "signIn" && (
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void run(async () => handleResult(await cognitoSignIn(email, password))); }}>
          {emailField}
          <div>
            <label htmlFor="cg-pw" className="label">
              Password
            </label>
            <input id="cg-pw" type="password" autoComplete="current-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" className="btn-primary w-full py-3.5" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <button type="button" className="block w-full text-center text-sm font-medium text-cocoa-soft hover:text-cocoa" onClick={() => go("forgot")}>
            Forgot password?
          </button>
        </form>
      )}

      {mode === "signUp" && (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const r = await cognitoSignUp(email, password);
              if (r.needsConfirmation) {
                go("confirm");
                setNotice(`We've emailed a 6-digit code to ${email}.`);
              } else {
                handleResult(await cognitoSignIn(email, password));
              }
            });
          }}
        >
          {emailField}
          <div>
            <label htmlFor="cg-newpw" className="label">
              Choose a password
            </label>
            <input id="cg-newpw" type="password" autoComplete="new-password" minLength={8} className="input" value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby="pw-hint" required />
            <p id="pw-hint" className="mt-1.5 text-xs text-cocoa-soft">At least 8 characters, including a number.</p>
          </div>
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" className="btn-primary w-full py-3.5" disabled={busy}>
            {busy ? "Creating account…" : "Create account"}
          </button>
        </form>
      )}

      {mode === "confirm" && (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await cognitoConfirmSignUp(email, code);
              if (password) handleResult(await cognitoSignIn(email, password));
              else {
                go("signIn");
                setNotice("Email verified. Please sign in.");
              }
            });
          }}
        >
          <h2 className="font-display text-xl font-semibold">Check your email</h2>
          <div>
            <label htmlFor="cg-code" className="label">
              Verification code
            </label>
            <input id="cg-code" inputMode="numeric" autoComplete="one-time-code" className="input tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value)} required />
          </div>
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" className="btn-primary w-full py-3.5" disabled={busy}>
            {busy ? "Verifying…" : "Verify and sign in"}
          </button>
          <button
            type="button"
            className="block w-full text-center text-sm font-medium text-cocoa-soft hover:text-cocoa"
            onClick={() => void run(async () => { await cognitoResendCode(email); setNotice("New code sent."); })}
          >
            Send a new code
          </button>
        </form>
      )}

      {mode === "newPassword" && (
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void run(async () => handleResult(await cognitoCompleteNewPassword(newPassword))); }}>
          <h2 className="font-display text-xl font-semibold">Set a new password</h2>
          <p className="text-sm text-cocoa-soft">Your account needs a new password before you can continue.</p>
          <div>
            <label htmlFor="cg-np" className="label">
              New password
            </label>
            <input id="cg-np" type="password" autoComplete="new-password" minLength={8} className="input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </div>
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" className="btn-primary w-full py-3.5" disabled={busy}>
            Save and sign in
          </button>
        </form>
      )}

      {mode === "forgot" && (
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void run(async () => { await cognitoResetPassword(email); go("forgotConfirm"); setNotice(`We've emailed a code to ${email}.`); }); }}>
          <h2 className="font-display text-xl font-semibold">Reset your password</h2>
          {emailField}
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" className="btn-primary w-full py-3.5" disabled={busy}>
            Email me a code
          </button>
          <button type="button" className="block w-full text-center text-sm font-medium text-cocoa-soft hover:text-cocoa" onClick={() => go("signIn")}>
            Back to sign in
          </button>
        </form>
      )}

      {mode === "forgotConfirm" && (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await cognitoConfirmResetPassword(email, code, newPassword);
              setPassword(newPassword);
              handleResult(await cognitoSignIn(email, newPassword));
            });
          }}
        >
          <h2 className="font-display text-xl font-semibold">Choose a new password</h2>
          <div>
            <label htmlFor="cg-rcode" className="label">
              Code from the email
            </label>
            <input id="cg-rcode" inputMode="numeric" autoComplete="one-time-code" className="input" value={code} onChange={(e) => setCode(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="cg-rpw" className="label">
              New password
            </label>
            <input id="cg-rpw" type="password" autoComplete="new-password" minLength={8} className="input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </div>
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" className="btn-primary w-full py-3.5" disabled={busy}>
            Save and sign in
          </button>
        </form>
      )}
    </div>
  );
}
