import { useMemo, useState } from "react";
import { BookOpenCheck, Plus, Trash2 } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { errMessage, useToast } from "@/accounts/components/toaster";
import { exportCsv, fmtDate, money, today } from "@/accounts/lib/accounting";
import { filterRows } from "@/accounts/lib/list-utils";
import { useConfirm } from "@/accounts/components/confirm";
import {
  type Voucher,
  type VoucherLineInput,
  useCancelDraftVoucher,
  useReverseVoucher,
  useCreateVoucher,
  useLedgers,
  usePostVoucherDirect,
  useUpdateVoucher,
  useVouchers,
} from "@/accounts/lib/queries/accounting";
import { DialogFooter, Empty, ErrorBanner, Field, Header, ListToolbar, Modal, NoResults, Status, Table, TableSkeleton, button, input, ledgerName, secondary, textarea, useListFilters } from "@/accounts/components/page-kit";

// A single-amount working copy of a voucher line for the journal register
// editor. `side` decides which of debit/credit the amount posts as.
type EditableVoucherLine = { key: string; ledgerId: string; side: "debit" | "credit"; amount: number; narration: string };
const newVoucherLine = (side: "debit" | "credit" = "debit", ledgerId = ""): EditableVoucherLine => ({
  key: Math.random().toString(36).slice(2), ledgerId, side, amount: 0, narration: "",
});
type EditableVoucher = { id?: string; number?: string; invoiceReference: string; date: string; reference: string; narration: string; lines: EditableVoucherLine[] };

export function JournalRegisterPage() {
  const { companyId } = useAccounting();
  const { data: ledgers } = useLedgers(companyId);
  const toast = useToast();
  const { data: vouchers, isLoading, error: loadError, refetch } = useVouchers(companyId, "journal");
  const createVoucher = useCreateVoucher(companyId);
  const updateVoucher = useUpdateVoucher(companyId);
  const postDirect = usePostVoucherDirect(companyId);
  const cancelDraft = useCancelDraftVoucher(companyId);
  const reverse = useReverseVoucher(companyId);
  const [editing, setEditing] = useState<EditableVoucher | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [focusKey, setFocusKey] = useState("");
  const [confirm, confirmDialog] = useConfirm();
  const filters = useListFilters(["status"]);
  const rowBusy = cancelDraft.isPending || reverse.isPending;
  const sums = (v: Voucher) => ({ debit: v.lines.reduce((t, l) => t + Number(l.debit), 0), credit: v.lines.reduce((t, l) => t + Number(l.credit), 0) });
  const items = (v: Voucher) => [...new Set(v.lines.map((l) => ledgerName(ledgers, l.ledgerId)).filter(Boolean))].join(", ");
  const shown = useMemo(() => filterRows(vouchers ?? [], filters.f, {
    search: (v) => `${v.voucherNumber} ${v.invoiceReference ?? ""} ${v.externalReference ?? ""} ${v.narration} ${items(v)}`,
    date: (v) => v.voucherDate,
    facets: { status: (v) => v.status },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [vouchers, ledgers, filters.f]);
  const act = (run: () => Promise<unknown>, done: string, fail: string) => run().then(() => toast.success(done), (err) => toast.error(errMessage(err, fail)));
  const exportRows = () => exportCsv("journal-register.csv",
    ["Journal No.", "Invoice No.", "Date", "Items / Accounts", "Reference", "Narration", "Debit", "Credit", "Status"],
    shown.map((v) => [v.voucherNumber, v.invoiceReference ?? "", v.voucherDate, items(v), v.externalReference ?? "", v.narration, sums(v).debit, sums(v).credit, v.status]));

  const create = () => {
    setError("");
    setEditing({
      // number is assigned by the backend's counter on save
      invoiceReference: "", date: today(), reference: "", narration: "",
      lines: [newVoucherLine("debit"), newVoucherLine("credit")],
    });
  };
  const edit = (v: Voucher) => {
    setError("");
    setEditing({
      id: v.id, number: v.voucherNumber, invoiceReference: v.invoiceReference ?? "", date: v.voucherDate,
      reference: v.externalReference ?? "", narration: v.narration,
      lines: v.lines.map((l) => ({ key: l.id, ledgerId: l.ledgerId, side: Number(l.credit) > 0 ? "credit" : "debit", amount: Number(l.credit) > 0 ? Number(l.credit) : Number(l.debit), narration: l.narration })),
    });
  };
  const updateLine = (index: number, changes: Partial<EditableVoucherLine>) => {
    if (!editing) return;
    setEditing({ ...editing, lines: editing.lines.map((line, i) => (i === index ? { ...line, ...changes } : line)) });
  };
  const totalDebit = editing?.lines.filter((l) => l.side === "debit").reduce((sum, l) => sum + l.amount, 0) ?? 0;
  const totalCredit = editing?.lines.filter((l) => l.side === "credit").reduce((sum, l) => sum + l.amount, 0) ?? 0;
  const difference = Math.abs(totalDebit - totalCredit);

  const save = async (post: boolean) => {
    if (!editing || busy) return;
    if (editing.lines.length < 2 || editing.lines.some((l) => !l.ledgerId || l.amount <= 0)) {
      setError("Add at least two items, each with an account and a positive amount.");
      return;
    }
    if (difference > 0.005) {
      setError("Debit and credit totals must balance.");
      return;
    }
    const input = {
      voucherType: "journal", voucherDate: editing.date, narration: editing.narration,
      externalReference: editing.reference || undefined, invoiceReference: editing.invoiceReference || undefined,
      lines: editing.lines.map<VoucherLineInput>((l) => ({ ledgerId: l.ledgerId, side: l.side, amount: l.amount.toFixed(4), narration: l.narration || undefined })),
    };
    setBusy(true);
    setError("");
    try {
      const voucher = editing.id
        ? await updateVoucher.mutateAsync({ voucherId: editing.id, input })
        : await createVoucher.mutateAsync(input);
      if (post) await postDirect.mutateAsync(voucher.id);
      toast.success(`Journal ${voucher.voucherNumber} ${post ? "posted" : editing.id ? "updated" : "saved as draft"}`);
      setEditing(null);
    } catch (err) {
      const message = errMessage(err, "Could not save journal entry");
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {confirmDialog}
      <Header
        title="Journal Register"
        description="Record invoice-linked debit and credit entries by item or account."
        action={<button className={button} onClick={create}><Plus className="w-4" />New Journal Entry</button>}
      />
      <ErrorBanner error={loadError} what="journal entries" onRetry={() => refetch()} />
      {!!vouchers?.length && (
        <ListToolbar filters={filters} count={shown.length} total={vouchers.length} placeholder="Search number, invoice no., narration, account" onExport={exportRows}
          selects={[{ key: "status", label: "All statuses", options: [["draft", "Draft"], ["posted", "Posted"], ["reversed", "Reversed"]] }]} />
      )}
      {isLoading && <TableSkeleton cols={8} />}
      {!!shown.length && (
        <Table headers={["Journal No.", "Invoice No.", "Date", "Items / Accounts", "Reference", "Debit", "Credit", "Status", "Actions"]}>
          <>
            {shown.map((v) => (
              <tr key={v.id}>
                <td className="nowrap font-medium">{v.voucherNumber}</td>
                <td>{v.invoiceReference || "—"}</td>
                <td className="nowrap">{fmtDate(v.voucherDate)}</td>
                <td>{items(v) || "—"}</td>
                <td>{v.externalReference || "—"}</td>
                <td className="num">{money(sums(v).debit)}</td>
                <td className="num">{money(sums(v).credit)}</td>
                <td><Status value={v.status} /></td>
                <td className="acts">
                  {v.status === "draft" && (
                    <>
                      <button className={secondary} disabled={rowBusy} onClick={() => edit(v)}>Edit</button>
                      <button className={secondary} disabled={rowBusy} onClick={() => confirm({ title: "Delete this draft?", message: `${v.voucherNumber} will be removed. It was never posted, so no ledger is affected.`, confirmLabel: "Delete draft", onConfirm: () => act(() => cancelDraft.mutateAsync(v.id), `Draft ${v.voucherNumber} deleted`, "Could not delete journal entry") })}>Delete</button>
                    </>
                  )}
                  {v.status === "posted" && (
                    <button className={secondary} disabled={rowBusy} onClick={() => confirm({ title: "Reverse this entry?", message: `A new opposite entry will be posted to cancel out ${v.voucherNumber}. The original stays on record.`, confirmLabel: "Reverse entry", onConfirm: () => act(() => reverse.mutateAsync({ voucherId: v.id, reason: `Reversal of ${v.voucherNumber}` }), `Journal ${v.voucherNumber} reversed`, "Could not reverse journal entry") })}>Reverse</button>
                  )}
                </td>
              </tr>
            ))}
          </>
        </Table>
      )}
      {!isLoading && !!vouchers?.length && !shown.length && <NoResults onClear={filters.clear} />}
      {!isLoading && !loadError && !vouchers?.length && (
        <Empty text="Create a journal entry for rent, salaries, utilities, adjustments, and other debit or credit transactions." />
      )}
      {editing && (
        <Modal
          onClose={() => setEditing(null)}
          title="Journal entry"
          description="Build a balanced debit and credit entry, then post it to the ledger."
          documentNumber={editing.number ?? "Assigned when saved"}
          icon={<BookOpenCheck className="h-5 w-5" />}
          value={editing}
          onSubmit={() => save(false)}
          footer={
            <DialogFooter
              message="Posting creates an immutable ledger entry. Ctrl+Enter saves a draft." error={error} busy={busy}
              secondaryLabel="Save as draft" primaryLabel="Post journal"
              onSecondary={() => save(false)} onPrimary={() => save(true)}
            />
          }
        >
          <div className="space-y-5">
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
              <Field label="Journal number"><input className={input} readOnly placeholder="Assigned when saved" value={editing.number ?? ""} /></Field>
              <Field label="Invoice number"><input data-autofocus className={input} placeholder="e.g. INV-1042" value={editing.invoiceReference} onChange={(e) => setEditing({ ...editing, invoiceReference: e.target.value })} /></Field>
              <Field label="Journal date"><input type="date" className={input} value={editing.date} onChange={(e) => setEditing({ ...editing, date: e.target.value })} /></Field>
              <Field label="Reference"><input className={input} placeholder="Optional reference" value={editing.reference} onChange={(e) => setEditing({ ...editing, reference: e.target.value })} /></Field>
            </div>
            <div className="overflow-auto rounded-2xl border border-[#E7E2D8] bg-white">
              <table className="min-w-[820px] w-full text-left text-sm">
                <thead className="bg-[#F6F3ED]">
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    <th className="px-2 py-2">Item / account</th>
                    <th className="px-2 py-2">Description</th>
                    <th className="px-2 py-2">Debit / Credit</th>
                    <th className="px-2 py-2 text-right">Amount</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {editing.lines.map((line, index) => (
                    <tr className="border-t border-[#EEEAE2]" key={line.key}>
                      <td className="p-2">
                        <select autoFocus={line.key === focusKey} className={input} value={line.ledgerId} onChange={(e) => updateLine(index, { ledgerId: e.target.value })}>
                          <option value="">Select item</option>
                          {ledgers?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                      </td>
                      <td className="p-2"><input className={input} placeholder="Item details" value={line.narration} onChange={(e) => updateLine(index, { narration: e.target.value })} /></td>
                      <td className="p-2">
                        <select className={input} value={line.side} onChange={(e) => updateLine(index, { side: e.target.value as "debit" | "credit" })}>
                          <option value="debit">Debit</option>
                          <option value="credit">Credit</option>
                        </select>
                      </td>
                      <td className="p-2">
                        <input type="number" min="0" step="0.01" className={`${input} text-right tabular-nums`} placeholder="0.00" value={line.amount || ""} onChange={(e) => updateLine(index, { amount: Number(e.target.value) })}
                          onKeyDown={(e) => {
                            // Enter on the last line's amount adds the next line, on the side that closes the gap
                            if (e.key !== "Enter" || e.ctrlKey || e.metaKey || index !== editing.lines.length - 1) return;
                            e.preventDefault();
                            const next = newVoucherLine(totalDebit > totalCredit ? "credit" : "debit");
                            setFocusKey(next.key);
                            setEditing({ ...editing, lines: [...editing.lines, next] });
                          }} />
                      </td>
                      <td className="p-2">
                        <button aria-label="Remove journal line" className="mt-1.5 inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 transition hover:bg-red-50 hover:text-red-600"
                          onClick={() => setEditing({ ...editing, lines: editing.lines.filter((_, i) => i !== index) })}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className={`mt-3 ${secondary}`} onClick={() => { const next = newVoucherLine(totalDebit > totalCredit ? "credit" : "debit"); setFocusKey(next.key); setEditing({ ...editing, lines: [...editing.lines, next] }); }}>
              <Plus className="mr-1 inline w-3" />Add item
            </button>
            <Field label="Notes / narration">
              <textarea className={textarea} placeholder="Describe the reason for this journal entry..." value={editing.narration} onChange={(e) => setEditing({ ...editing, narration: e.target.value })} />
            </Field>
            <div className={`grid gap-3 rounded-2xl border p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-center ${difference < 0.005 && totalDebit > 0 ? "border-emerald-200 bg-emerald-50/70" : "border-amber-200 bg-amber-50/70"}`}>
              <div>
                <div className="text-xs text-gray-500">Total debit</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{money(totalDebit)}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500">Total credit</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{money(totalCredit)}</div>
              </div>
              <span className={`w-fit rounded-full px-3 py-1.5 text-xs font-bold ${difference < 0.005 && totalDebit > 0 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                {difference < 0.005 && totalDebit > 0 ? "Balanced" : `Difference ${money(difference)}`}
              </span>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default JournalRegisterPage;
