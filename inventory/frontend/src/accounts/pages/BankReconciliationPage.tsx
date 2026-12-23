import { useEffect, useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { errMessage, useToast } from "@/accounts/components/toaster";
import { fmtDate, money, today } from "@/accounts/lib/accounting";
import { itemKey, matchStatement, type BookItem } from "@/accounts/lib/bankMatcher";
import { useLedgerReport, useLedgers } from "@/accounts/lib/queries/accounting";
import { useBookItems, useClearBookItems } from "@/accounts/lib/queries/bankReconciliation";
import { COLUMN_KEYS, detectColumns, extractLines, gridFromFile, type ColumnKey, type ColumnMapping, type Grid, type StatementLine } from "@/accounts/lib/statementParser";
import { Empty, ErrorBanner, Field, Header, Section, Status, Table, TableSkeleton, button, input, secondary } from "@/accounts/components/page-kit";

const LABEL: Record<ColumnKey, string> = { date: "Date", description: "Narration", reference: "Reference / Chq no", debit: "Withdrawal (debit)", credit: "Deposit (credit)", balance: "Balance" };
const amountOf = (l: StatementLine) => l.debit || l.credit;
const bookAmount = (i: BookItem) => Number(i.amount);
const bookLabel = (i: BookItem) => `${i.number} · ${i.party} · ${fmtDate(i.date)} · ${money(bookAmount(i))}`;

export function BankReconciliationPage() {
  const { companyId } = useAccounting();
  const toast = useToast();
  const { data: ledgers } = useLedgers(companyId);
  const bankLedgers = useMemo(() => (ledgers ?? []).filter((l) => l.nature === "asset" && (l as { scheduleIIIMap?: string | null }).scheduleIIIMap === "Cash and cash equivalents"), [ledgers]);
  const [ledgerId, setLedgerId] = useState("");
  const bankLedgerId = ledgerId || bankLedgers.find((l) => l.name === "Main Bank")?.id || bankLedgers[0]?.id || "";
  const [from, setFrom] = useState(() => `${today().slice(0, 8)}01`);
  const [to, setTo] = useState(today);

  const { data: items, isLoading, error, refetch } = useBookItems(companyId, bankLedgerId, to);
  const { data: report } = useLedgerReport(companyId, bankLedgerId, undefined, to);
  const clear = useClearBookItems(companyId, bankLedgerId);

  const [fileName, setFileName] = useState("");
  const [grid, setGrid] = useState<Grid | null>(null);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [showMapping, setShowMapping] = useState(false);
  const [fileError, setFileError] = useState("");
  const [typedClosing, setTypedClosing] = useState("");
  const [pairs, setPairs] = useState<Record<number, string>>({}); // statement line index -> book item key
  const [done, setDone] = useState<Set<number>>(new Set());
  const autoFor = useRef("");

  const lines = useMemo(() => (grid && mapping ? extractLines(grid, headerRow, mapping).lines.filter((l) => l.date >= from && l.date <= to) : []), [grid, headerRow, mapping, from, to]);
  const fileClosing = useMemo(() => {
    const withBalance = lines.filter((l) => l.balance !== undefined);
    return withBalance.reduce<StatementLine | undefined>((best, l) => (!best || l.date >= best.date ? l : best), undefined)?.balance;
  }, [lines]);
  const pending = useMemo(() => (items ?? []).filter((i) => i.clearance === "Pending"), [items]);
  const byKey = useMemo(() => new Map(pending.map((i) => [itemKey(i), i])), [pending]);

  // Auto-match once per (file, ledger, period) when both sides are loaded; later edits are the user's.
  useEffect(() => {
    if (!lines.length || !items) return;
    const key = `${fileName}|${bankLedgerId}|${from}|${to}|${lines.length}|${headerRow}|${JSON.stringify(mapping)}`;
    if (autoFor.current === key) return;
    autoFor.current = key;
    setDone(new Set());
    setPairs(Object.fromEntries(matchStatement(lines, items).map((m) => [m.line, m.item])));
  }, [lines, items, fileName, bankLedgerId, from, to, headerRow, mapping]);

  const load = async (file: File) => {
    setFileError("");
    try {
      const g = await gridFromFile(file);
      const d = detectColumns(g);
      setGrid(g); setHeaderRow(d.headerRow); setMapping(d.mapping); setShowMapping(!d.ok); setFileName(file.name); setTypedClosing("");
    } catch (err) {
      setFileError(errMessage(err, "Could not read this file"));
    }
  };

  const paired = new Set(Object.values(pairs));
  const matchedIdx = lines.map((_, i) => i).filter((i) => pairs[i] && byKey.has(pairs[i]) && !done.has(i));
  const unmatchedLines = lines.map((_, i) => i).filter((i) => !matchedIdx.includes(i) && !done.has(i));
  const unmatchedBook = pending.filter((i) => !paired.has(itemKey(i)));

  const confirm = async (idx: number[]) => {
    const picked = idx.map((i) => byKey.get(pairs[i])!);
    try {
      await clear.mutateAsync({ items: picked.map(({ type, id }) => ({ type, id })), clearance: "Cleared" });
      setDone((d) => new Set([...d, ...idx]));
      setPairs((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !idx.includes(Number(k)))));
      toast.success(`${picked.length} item${picked.length === 1 ? "" : "s"} marked cleared`);
    } catch (err) { toast.error(errMessage(err, "Could not mark items cleared")); }
  };
  const setPair = (i: number, key: string) => setPairs((p) => { const n = { ...p }; if (key) n[i] = key; else delete n[i]; return n; });

  const bookBalance = Number(report?.rows.at(-1)?.runningBalance ?? 0);
  const unclearedOut = pending.filter((i) => i.direction === "out").reduce((s, i) => s + bookAmount(i), 0);
  const unclearedIn = pending.filter((i) => i.direction === "in").reduce((s, i) => s + bookAmount(i), 0);
  const closing = typedClosing !== "" ? Number(typedClosing) : fileClosing;
  // bank balance = book balance + payments the bank hasn't paid yet - receipts it hasn't credited yet
  const expected = bookBalance + unclearedOut - unclearedIn;
  const difference = closing === undefined || Number.isNaN(closing) ? undefined : Math.round((closing - expected) * 100) / 100;
  const reconciled = difference === 0;

  const matchedRow = (i: number) => {
    const l = lines[i], b = byKey.get(pairs[i])!;
    return (
      <tr key={i}>
        <td className="nowrap">{fmtDate(l.date)}</td>
        <td>{l.description}<div className="text-xs text-gray-500">{l.reference}</div></td>
        <td className="num">{money(amountOf(l))}</td>
        <td>{b.number} · {b.party}<div className="text-xs text-gray-500">{fmtDate(b.date)} {b.reference}</div></td>
        <td className={`num ${Math.round(amountOf(l) * 100) !== Math.round(bookAmount(b) * 100) ? "text-red-600" : ""}`}>{money(bookAmount(b))}</td>
        <td className="acts">
          <button className={secondary} disabled={clear.isPending} onClick={() => confirm([i])}>Confirm</button>
          <button className={secondary} onClick={() => setPair(i, "")}>Unmatch</button>
        </td>
      </tr>
    );
  };

  const candidates = (l: StatementLine) => pending.filter((b) => !paired.has(itemKey(b)) && b.direction === (l.debit ? "out" : "in"))
    .sort((a, b) => Number(Math.round(bookAmount(b) * 100) === Math.round(amountOf(l) * 100)) - Number(Math.round(bookAmount(a) * 100) === Math.round(amountOf(l) * 100)));

  return (
    <div className="space-y-6">
      <Header title="Bank Reconciliation" description="Match a bank statement to posted bank payments and receipts, then mark them cleared." />
      <div className="grid gap-4 rounded-2xl border border-[#E7E2D8] bg-white p-4 md:grid-cols-4">
        <Field label="Bank / cash account">
          <select className={input} value={bankLedgerId} onChange={(e) => setLedgerId(e.target.value)}>
            {bankLedgers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </Field>
        <Field label="Statement from"><input type="date" className={input} value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Statement to"><input type="date" className={input} value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Statement file (.csv / .xlsx)">
          <label className={`${secondary} mt-1.5 w-full cursor-pointer`}>
            <Upload className="h-4 w-4" />{fileName || "Choose file"}
            <input type="file" accept=".csv,.xlsx" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = ""; }} />
          </label>
        </Field>
      </div>
      {fileError && <p className="text-sm text-red-600" role="alert">{fileError}</p>}
      <ErrorBanner error={error} what="book items" onRetry={() => refetch()} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[["Book balance", money(bookBalance)], ["Uncleared payments", money(unclearedOut)], ["Uncleared receipts", money(unclearedIn)]].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-[#E7E2D8] bg-white p-4"><div className="text-xs font-semibold uppercase tracking-wide text-gray-500">{k}</div><div className="mt-1 text-xl font-bold tabular-nums">{v}</div></div>
        ))}
        <div className="rounded-2xl border border-[#E7E2D8] bg-white p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">Statement closing balance</div>
          <input aria-label="Statement closing balance" type="number" className={input} placeholder={fileClosing === undefined ? "Enter from statement" : String(fileClosing)} value={typedClosing} onChange={(e) => setTypedClosing(e.target.value)} />
        </div>
        <div className={`rounded-2xl border p-4 ${difference === undefined ? "border-[#E7E2D8] bg-white" : reconciled ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-red-300 bg-red-50 text-red-800"}`}>
          <div className="text-xs font-semibold uppercase tracking-wide">Difference</div>
          <div className="mt-1 text-xl font-bold tabular-nums">{difference === undefined ? "—" : money(difference)}</div>
          <div className="text-xs">{difference === undefined ? "Enter the closing balance" : reconciled ? "Reconciled" : "Statement closing minus (book + uncleared payments - uncleared receipts)"}</div>
        </div>
      </div>

      {grid && mapping && (
        <Section title="Statement columns" description={`${lines.length} lines in the period read from ${fileName}.`}
          action={<button className={secondary} onClick={() => setShowMapping((v) => !v)}>{showMapping ? "Hide mapping" : "Fix column mapping"}</button>}>
          {showMapping && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Field label="Header row">
                <select className={input} value={headerRow} onChange={(e) => { const r = Number(e.target.value); setHeaderRow(r); setMapping(detectColumns(grid.slice(r)).mapping); }}>
                  {grid.slice(0, 40).map((row, r) => <option key={r} value={r}>{r + 1}: {row.filter(Boolean).slice(0, 4).join(", ")}</option>)}
                </select>
              </Field>
              {COLUMN_KEYS.map((k) => (
                <Field key={k} label={LABEL[k]}>
                  <select className={input} value={mapping[k]} onChange={(e) => setMapping({ ...mapping, [k]: Number(e.target.value) })}>
                    <option value={-1}>(none)</option>
                    {(grid[headerRow] ?? []).map((h, c) => <option key={c} value={c}>{String(h ?? "") || `Column ${c + 1}`}</option>)}
                  </select>
                </Field>
              ))}
            </div>
          )}
        </Section>
      )}

      {isLoading && <TableSkeleton cols={6} />}
      {!grid && !isLoading && <Empty text="Upload a bank statement to start matching. Files are read in your browser and never uploaded." />}
      {!!grid && (
        <>
          <Section title={`Matched (${matchedIdx.length})`} description="Suggested by amount, reference, date and name. Confirming marks the book items Cleared."
            action={<button className={button} disabled={!matchedIdx.length || clear.isPending} onClick={() => confirm(matchedIdx)}>Confirm all</button>}>
            {matchedIdx.length ? <Table headers={["Date", "Statement line", "Amount", "Book item", "Book amount", "Actions"]}>{matchedIdx.map(matchedRow)}</Table> : <Empty text="No matched lines pending confirmation." />}
          </Section>
          <Section title={`Unmatched statement lines (${unmatchedLines.length})`} description="Pick the book item each line belongs to. Bank charges and interest usually have none.">
            {unmatchedLines.length ? (
              <Table headers={["Date", "Narration", "Withdrawal", "Deposit", "Book item"]}>
                {unmatchedLines.map((i) => (
                  <tr key={i}>
                    <td className="nowrap">{fmtDate(lines[i].date)}</td>
                    <td>{lines[i].description}<div className="text-xs text-gray-500">{lines[i].reference}</div></td>
                    <td className="num">{lines[i].debit ? money(lines[i].debit) : ""}</td>
                    <td className="num">{lines[i].credit ? money(lines[i].credit) : ""}</td>
                    <td>
                      <select aria-label="Match to book item" className={`${input} !mt-0`} value="" onChange={(e) => setPair(i, e.target.value)}>
                        <option value="">Choose…</option>
                        {candidates(lines[i]).map((b) => <option key={itemKey(b)} value={itemKey(b)}>{bookLabel(b)}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : <Empty text="Every statement line is matched." />}
          </Section>
          <Section title={`Unmatched book items (${unmatchedBook.length})`} description="Posted but not on this statement yet: these are the uncleared items in the summary.">
            {unmatchedBook.length ? (
              <Table headers={["Number", "Date", "Party", "Reference", "Direction", "Amount", "Clearance"]}>
                {unmatchedBook.map((b) => (
                  <tr key={itemKey(b)}>
                    <td className="nowrap font-medium">{b.number}</td><td className="nowrap">{fmtDate(b.date)}</td><td>{b.party}</td><td>{b.reference}</td>
                    <td>{b.direction === "in" ? "Receipt" : "Payment"}</td><td className="num">{money(bookAmount(b))}</td><td><Status value={b.clearance} /></td>
                  </tr>
                ))}
              </Table>
            ) : <Empty text="No uncleared book items." />}
          </Section>
        </>
      )}
    </div>
  );
}

export default BankReconciliationPage;
