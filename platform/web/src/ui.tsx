import type React from "react";

/** Small presentational helpers for the Almanac pages (Tailwind classes from almanac-ui.css). */

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`logo-tile ${className}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5V5a2 2 0 0 1 2-2h12v15H6.5A2.5 2.5 0 0 0 4 20.5 2.5 2.5 0 0 0 6.5 23H18" />
        <path d="m9 10 2.5-4.5L14 10m-4.2-1.3h3.4" />
      </svg>
    </span>
  );
}

export function PageHeader({ eyebrow, title, children, actions }: { eyebrow?: string; title: React.ReactNode; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-3xl">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">{title}</h1>
        {children && <div className="mt-3 text-base leading-relaxed text-slate-600">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Code({ children }: { children: React.ReactNode }) {
  return <code className="code">{children}</code>;
}

export function Table({ head, children }: { head: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** One muted line instead of a bare table header. */
export function EmptyRow({ cols, children }: { cols: number; children: React.ReactNode }) {
  return <tr><td colSpan={cols} className="empty">{children}</td></tr>;
}

export function Loading() {
  return (
    <div className="flex items-center gap-3 py-10 text-slate-500">
      <span className="size-4 animate-spin rounded-full border-2 border-violet-200 border-t-violet-600" /> Loading…
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return <div className="callout callout-bad">{children}</div>;
}

export const INTERFACE_STYLE: Record<string, string> = {
  a2ui: "bg-violet-50 text-violet-700 ring-violet-200",
  api: "bg-sky-50 text-sky-700 ring-sky-200",
  mcp: "bg-amber-50 text-amber-800 ring-amber-200",
  a2a: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};
