import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Download, RefreshCw, Search, X } from "lucide-react";
import { useConfirm } from "@/accounts/components/confirm";
import type { Ledger } from "@/accounts/lib/queries/accounting";

// Row actions (Post/Cancel/Delete on an already-saved item) fire outside the
// edit dialog, so they can't use its inline `error` banner — this surfaces
// their failures instead of letting the button silently do nothing.
export function rowActionError(setter: (message: string) => void, fallback: string) {
  return (err: unknown) => setter(err instanceof Error ? err.message : fallback);
}

export function ledgerName(ledgers: Ledger[] | undefined, id: string) {
  return ledgers?.find((l) => l.id === id)?.name ?? "";
}

export const input =
  "mt-1.5 h-10 w-full rounded-xl border border-[#DCD7CD] bg-white px-3.5 text-sm text-gray-900 shadow-sm outline-none transition placeholder:text-gray-400 hover:border-[#C9C2B5] focus:border-gray-900 focus:ring-2 focus:ring-gray-900/10";
export const textarea = `${input} h-auto min-h-24 resize-y py-3`;
export const button =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-gray-900 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";
export const secondary =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#D9D4C9] bg-white px-4 text-sm font-semibold text-gray-700 shadow-sm transition hover:border-[#BEB6A8] hover:bg-[#F8F6F1] focus:outline-none focus:ring-2 focus:ring-gray-400 focus:ring-offset-2";

export function Header({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-4xl font-serif font-bold text-gray-900">{title}</h1>
        <p className="mt-1 text-sm text-gray-600">{description}</p>
      </div>
      {action}
    </div>
  );
}
const PILL: Record<string, string> = {
  posted: "bg-emerald-50 text-emerald-700 ring-emerald-200", paid: "bg-emerald-50 text-emerald-700 ring-emerald-200", cleared: "bg-emerald-50 text-emerald-700 ring-emerald-200", issued: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  cancelled: "bg-red-50 text-red-700 ring-red-200", overdue: "bg-red-50 text-red-700 ring-red-200",
  draft: "bg-gray-100 text-gray-600 ring-gray-200", reversed: "bg-violet-50 text-violet-700 ring-violet-200",
  "partially paid": "bg-sky-50 text-sky-700 ring-sky-200",
};
/** One pill for every status in the module; unknown values (Pending, Unpaid, submitted…) read as "needs attention". */
export function Status({ value }: { value: string }) {
  const c = PILL[value.toLowerCase()] ?? "bg-amber-50 text-amber-700 ring-amber-200";
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${c}`}>{value}</span>;
}
/**
 * Dialog shell. `value` = the form state: if it differs from what it was on open, Escape/backdrop/X ask before discarding.
 * `onSubmit` runs on Ctrl/Cmd+Enter. The first field (or `data-autofocus`) is focused on open.
 */
export function Modal({ children, onClose, title, description, documentNumber, icon, footer, value, onSubmit }: {
  children: React.ReactNode; onClose: () => void; title: string; description: string;
  documentNumber: string; icon: React.ReactNode; footer: React.ReactNode; value?: unknown; onSubmit?: () => void;
}) {
  const [ask, askDialog] = useConfirm();
  const box = useRef<HTMLDivElement>(null);
  const initial = useRef(JSON.stringify(value));
  const dirty = value !== undefined && JSON.stringify(value) !== initial.current;
  const live = useRef({ dirty, onClose, onSubmit, asking: false });
  live.current = { dirty, onClose, onSubmit, asking: Boolean(askDialog) };
  const close = () => {
    if (!live.current.dirty) return live.current.onClose();
    ask({ title: "Discard changes?", message: "You have unsaved changes in this form. Closing it will lose them.", confirmLabel: "Discard", onConfirm: live.current.onClose });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (live.current.asking) return;
      if (e.key === "Escape") close();
      else if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && live.current.onSubmit) { e.preventDefault(); live.current.onSubmit(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>("[data-autofocus]") ?? box.current?.querySelector<HTMLElement>("input:not([readonly]):not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled])");
    el?.focus();
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/55 p-3 backdrop-blur-[2px] sm:p-6"
      onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      {askDialog}
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="accounting-dialog-title"
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/50 bg-white shadow-[0_32px_90px_rgba(28,25,23,0.28)]">
        <div className="flex shrink-0 items-start justify-between gap-5 border-b border-[#EAE6DD] bg-gradient-to-r from-white to-[#FAF8F4] px-5 py-4 sm:px-7 sm:py-5">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gray-900 text-white shadow-sm">{icon}</div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="accounting-dialog-title" className="font-serif text-2xl font-bold tracking-tight text-gray-950 sm:text-3xl">{title}</h2>
                <span className="rounded-full border border-[#DED8CC] bg-white px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wide text-gray-600">{documentNumber}</span>
              </div>
              <p className="mt-1 max-w-2xl text-sm leading-5 text-gray-500">{description}</p>
            </div>
          </div>
          <button aria-label="Close dialog" onClick={close}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-gray-500 transition hover:bg-[#F0EDE6] hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-400">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-[#FCFBF9] px-5 py-5 sm:px-7 sm:py-6">{children}</div>
        <div className="shrink-0 border-t border-[#E5E1D8] bg-white/95 px-5 py-4 backdrop-blur sm:px-7">{footer}</div>
      </div>
    </div>
  );
}
export function Section({ title, description, action, children }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#E7E2D8] bg-white p-4 shadow-[0_1px_2px_rgba(28,25,23,0.04)] sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-gray-900">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-gray-500">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function DialogFooter({ message, error, busy, secondaryLabel, primaryLabel, onSecondary, onPrimary }: {
  message: string; error?: string; busy?: boolean; secondaryLabel: string; primaryLabel: string; onSecondary: () => void; onPrimary: () => void;
}) {
  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2 text-xs text-gray-500">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{message}</span>
        </div>
        <div className="flex shrink-0 gap-2">
          <button className={secondary} disabled={busy} onClick={onSecondary}>{secondaryLabel}</button>
          <button className={button} disabled={busy} onClick={onPrimary}>{busy ? "Saving…" : primaryLabel}</button>
        </div>
      </div>
      {error && <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">{error}</div>}
    </div>
  );
}

const RIGHT = new Set(["Debit", "Credit", "Amount", "Total", "Paid", "Outstanding", "Running balance", "Balance", "Qty", "Rate"]);
/** Scrolls inside its card (both axes); the header row stays pinned (see .acc-table in accounts.css). Right-align numeric columns by header name or `.num` cells. */
export function Table({ headers, children }: { headers: string[]; children: React.ReactNode }) {
  return (
    <div className="max-h-[calc(100vh-15rem)] overflow-auto rounded-2xl border border-[#E7E2D8] bg-white shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
      <table className="acc-table min-w-full text-left text-sm">
        <thead className="bg-[#F6F3ED] font-semibold uppercase text-gray-500">
          <tr>{headers.map((h) => <th className={RIGHT.has(h) ? "text-right" : ""} key={h}>{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-[#F0EDE6]"><>{children}</></tbody>
      </table>
    </div>
  );
}
/** Placeholder rows while a table's data loads. */
export function TableSkeleton({ rows = 6, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[#E7E2D8] bg-white" aria-busy="true" aria-label="Loading">
      <div className="h-10 bg-[#F6F3ED]" />
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex gap-4 border-t border-[#F0EDE6] px-4 py-3.5">
          {Array.from({ length: cols }, (_, c) => <div key={c} className="h-4 flex-1 animate-pulse rounded bg-[#EFECE5]" style={{ opacity: 1 - c * 0.08 }} />)}
        </div>
      ))}
    </div>
  );
}
/** Query failure banner: <ErrorBanner error={q.error} onRetry={() => q.refetch()} /> renders nothing without an error. */
export function ErrorBanner({ error, onRetry, what = "this page" }: { error: unknown; onRetry: () => void; what?: string }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">Could not load {what}{error instanceof Error && error.message ? ` — ${error.message}` : "."}</span>
      <button className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-100" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" />Retry</button>
    </div>
  );
}

/** List filters kept in the URL (?q=&from=&to=&<extra>=). `extra` = additional filter params; `keep` = params read/set the same way but not counted or reset by Clear (e.g. a selected account). */
export function useListFilters(extra: string[] = [], keep: string[] = []) {
  const [sp, setSp] = useSearchParams();
  const keys = ["q", "from", "to", ...extra];
  const f: Record<string, string> = Object.fromEntries([...keys, ...keep].map((k) => [k, sp.get(k) ?? ""]));
  const edit = (fn: (n: URLSearchParams) => void) => setSp((prev) => { const n = new URLSearchParams(prev); fn(n); return n; }, { replace: true });
  return {
    f,
    set: (key: string, value: string) => edit((n) => (value ? n.set(key, value) : n.delete(key))),
    clear: () => edit((n) => keys.forEach((k) => n.delete(k))),
    active: keys.some((k) => f[k]),
  };
}
export type ListFilters = ReturnType<typeof useListFilters>;

/**
 * Search + date range + dropdown filters + count + CSV export. Pair with useListFilters and filterRows.
 * `selects`: [{ key, label: "All statuses", options: [[value, label], ...] }]; `children` = extra controls (e.g. an account picker).
 */
export function ListToolbar({ filters, count, total, placeholder = "Search…", selects = [], noDate, onExport, children }: {
  filters: ListFilters; count: number; total: number; placeholder?: string;
  selects?: { key: string; label: string; options: [string, string][] }[]; noDate?: boolean; onExport?: () => void; children?: React.ReactNode;
}) {
  const { f, set, clear, active } = filters;
  const small = "h-9 rounded-xl border border-[#DCD7CD] bg-white px-3 text-sm text-gray-900 shadow-sm outline-none transition hover:border-[#C9C2B5] focus:border-gray-900 focus:ring-2 focus:ring-gray-900/10";
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#E7E2D8] bg-white p-3 shadow-[0_1px_2px_rgba(28,25,23,0.04)]" data-no-print>
      <div className="relative min-w-[12rem] flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input aria-label="Search" className={`${small} w-full pl-9`} placeholder={placeholder} value={f.q} onChange={(e) => set("q", e.target.value)} />
      </div>
      {children}
      {!noDate && (
        <>
          <label className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">From<input type="date" className={`${small} mt-1 block`} value={f.from} max={f.to || undefined} onChange={(e) => set("from", e.target.value)} /></label>
          <label className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">To<input type="date" className={`${small} mt-1 block`} value={f.to} min={f.from || undefined} onChange={(e) => set("to", e.target.value)} /></label>
        </>
      )}
      {selects.map((s) => (
        <select key={s.key} aria-label={s.label} className={small} value={f[s.key]} onChange={(e) => set(s.key, e.target.value)}>
          <option value="">{s.label}</option>
          {s.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ))}
      <div className="ml-auto flex items-center gap-3">
        <span className="whitespace-nowrap text-xs text-gray-500" aria-live="polite">{count === total ? `${total} ${total === 1 ? "result" : "results"}` : `${count} of ${total}`}</span>
        {active && <button className="text-xs font-semibold text-gray-600 underline-offset-2 hover:underline" onClick={clear}>Clear</button>}
        {onExport && <button className={`${secondary} !h-9 !px-3`} disabled={!count} onClick={onExport}><Download className="h-4 w-4" />Export CSV</button>}
      </div>
    </div>
  );
}
/** Shown when rows exist but the filters hide them all. */
export function NoResults({ onClear }: { onClear: () => void }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#D9D4C9] bg-white/70 p-10 text-center text-sm text-gray-500">
      No results match your filters. <button className="font-semibold text-gray-900 underline" onClick={onClear}>Clear filters</button>
    </div>
  );
}
export function Empty({ text }: { text: string }) {
  if (text.startsWith("Loading")) {
    return (
      <div className="space-y-2.5 rounded-2xl border border-[#E7E2D8] bg-white p-5" aria-busy="true" aria-label={text}>
        {[100, 85, 92, 70].map((w) => <div key={w} className="h-4 animate-pulse rounded bg-[#EFECE5]" style={{ width: `${w}%` }} />)}
      </div>
    );
  }
  return <div className="rounded-2xl border border-dashed border-[#D9D4C9] bg-white/70 p-10 text-center text-sm text-gray-500">{text}</div>;
}
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-[13px] font-semibold text-gray-700">{label}{children}</label>;
}
export function Card({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#E7E2D8] bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
      <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</div>
      <div className="mt-1.5 text-2xl font-bold tabular-nums text-gray-900">{value}</div>
    </div>
  );
}
