import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="border-b border-line bg-ivory/60">
      <div className="container-page py-8 sm:py-10">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-cocoa sm:text-4xl">{title}</h1>
        {children && <div className="mt-2 text-cocoa-soft">{children}</div>}
      </div>
    </div>
  );
}

export function ErrorNote({ children, className = "" }: { children: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <p role="alert" className={`rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 ${className}`}>
      {children}
    </p>
  );
}

export function InfoNote({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`rounded-2xl bg-sugar px-4 py-3 text-sm text-cocoa ${className}`}>{children}</p>;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm text-cocoa-soft">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-cocoa/20 border-t-raspberry" aria-hidden="true" />
      {label}
    </span>
  );
}

export function CenteredMessage({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <div className="container-page flex flex-1 flex-col items-center justify-center py-20 text-center">
      <h1 className="font-display text-3xl font-semibold text-cocoa">{title}</h1>
      {children && <div className="mt-3 max-w-md text-cocoa-soft">{children}</div>}
      {action && (
        <Link href={action.href} className="btn-primary mt-7">
          {action.label}
        </Link>
      )}
    </div>
  );
}

export function PageLoading() {
  return (
    <div className="container-page flex flex-1 items-center justify-center py-24">
      <Spinner />
    </div>
  );
}
