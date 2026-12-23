import { useMemo, useState } from "react";
import { Landmark, Plus } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { errMessage, useToast } from "@/accounts/components/toaster";
import { exportCsv, fmtDate, money, today } from "@/accounts/lib/accounting";
import { filterRows, nextNumber } from "@/accounts/lib/list-utils";
import { useConfirm } from "@/accounts/components/confirm";
import {
  type BankPayment,
  type BankPaymentInput,
  useBankPayments,
  useCancelBankPayment,
  useCreateBankPayment,
  useLedgers,
  usePostBankPayment,
  usePurchaseInvoices,
  useSetBankPaymentClearance,
  useUpdateBankPayment,
} from "@/accounts/lib/queries/accounting";
import { DialogFooter, Empty, ErrorBanner, Field, Header, ListToolbar, Modal, NoResults, Section, Status, Table, TableSkeleton, button, input, ledgerName, secondary, textarea, useListFilters } from "@/accounts/components/page-kit";

type EditableBankPayment = {
  id?: string; number: string; date: string; payee: string; bankLedgerId: string; categoryLedgerId: string;
  linkedInvoiceId: string; mode: string; reference: string; amount: number; narration: string;
};

const PREFS_KEY = "accounts-bank-payment-prefs";
const MODES = ["Bank transfer", "UPI", "Cheque", "Cash", "Card"];
const readPrefs = (): { bankLedgerId?: string; mode?: string } => {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") ?? {}; } catch { return {}; }
};
const writePrefs = (bankLedgerId: string, mode: string) => {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({ bankLedgerId, mode })); } catch { /* storage unavailable */ }
};

export function BankPaymentsPage() {
  const { companyId } = useAccounting();
  const { data: ledgers } = useLedgers(companyId);
  const toast = useToast();
  const { data: payments, isLoading, error: loadError, refetch } = useBankPayments(companyId);
  const { data: invoices } = usePurchaseInvoices(companyId);
  const createPayment = useCreateBankPayment(companyId);
  const updatePayment = useUpdateBankPayment(companyId);
  const postPayment = usePostBankPayment(companyId);
  const cancelPayment = useCancelBankPayment(companyId);
  const setClearance = useSetBankPaymentClearance(companyId);
  const [editing, setEditing] = useState<EditableBankPayment | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const filters = useListFilters(["status", "clearance", "mode"]);
  const rowBusy = postPayment.isPending || cancelPayment.isPending || setClearance.isPending;
  const shown = useMemo(() => filterRows(payments ?? [], filters.f, {
    search: (p) => `${p.number} ${p.payee} ${p.reference}`,
    date: (p) => p.paymentDate,
    facets: { status: (p) => p.status, clearance: (p) => p.clearance, mode: (p) => p.mode },
  }), [payments, filters.f]);
  const act = (run: () => Promise<unknown>, done: string, fail: string) => run().then(() => toast.success(done), (err) => toast.error(errMessage(err, fail)));

  const bankLedgers = ledgers?.filter((l) => l.name === "Cash" || l.name === "Main Bank") ?? [];
  const categoryLedgers = ledgers?.filter((l) => l.nature === "expense" || l.name === "Vendor Advances" || l.name === "Accounts Payable") ?? [];
  const payableLedgerId = ledgers?.find((l) => l.name === "Accounts Payable")?.id ?? "";
  const openInvoices = invoices?.filter((i) => i.status === "posted" && i.outstanding > 0) ?? [];

  const fresh = (): EditableBankPayment => {
    const prefs = readPrefs();
    const remembered = bankLedgers.find((l) => l.id === prefs.bankLedgerId)?.id;
    return {
    number: nextNumber(payments?.map((p) => p.number) ?? [], "BP"), date: today(), payee: "",
    bankLedgerId: remembered ?? bankLedgers.find((l) => l.name === "Main Bank")?.id ?? "", categoryLedgerId: categoryLedgers.find((l) => l.name === "Rent Expense")?.id ?? "",
    linkedInvoiceId: "", mode: MODES.includes(prefs.mode ?? "") ? prefs.mode! : "Bank transfer", reference: "", amount: 0, narration: "",
    };
  };
  const edit = (p: BankPayment) => {
    setError("");
    setEditing({
      id: p.id, number: p.number, date: p.paymentDate, payee: p.payee, bankLedgerId: p.bankLedgerId,
      categoryLedgerId: p.categoryLedgerId ?? "", linkedInvoiceId: p.linkedPurchaseInvoiceId ?? "",
      mode: p.mode, reference: p.reference, amount: Number(p.amount), narration: p.narration,
    });
  };

  const save = async (post: boolean) => {
    if (!editing || busy) return;
    const linkedInvoice = invoices?.find((i) => i.id === editing.linkedInvoiceId);
    if (!editing.payee.trim() || editing.amount <= 0) { setError("Payee and a positive amount are required."); return; }
    if (!editing.linkedInvoiceId && !editing.categoryLedgerId) { setError("Choose a purpose/category, or link a purchase invoice."); return; }
    if (linkedInvoice && editing.amount > linkedInvoice.outstanding + 0.005) { setError("Payment exceeds invoice outstanding amount."); return; }
    const input: BankPaymentInput = {
      number: editing.number, paymentDate: editing.date, payee: editing.payee, bankLedgerId: editing.bankLedgerId,
      categoryLedgerId: editing.linkedInvoiceId ? undefined : (editing.categoryLedgerId || undefined),
      linkedPurchaseInvoiceId: editing.linkedInvoiceId || undefined, mode: editing.mode, reference: editing.reference,
      amount: editing.amount, narration: editing.narration,
    };
    setBusy(true);
    setError("");
    try {
      const saved = editing.id ? await updatePayment.mutateAsync({ id: editing.id, input }) : await createPayment.mutateAsync(input);
      if (post) await postPayment.mutateAsync(saved.id);
      writePrefs(editing.bankLedgerId, editing.mode);
      toast.success(`Bank payment ${saved.number} ${post ? "posted" : editing.id ? "updated" : "saved as draft"}`);
      setEditing(null);
    } catch (err) {
      const message = errMessage(err, "Could not save bank payment");
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const exportRows = () => exportCsv("bank-payments.csv",
    ["Number", "Date", "Payee", "Account", "Category", "Invoice", "Mode", "Reference", "Amount", "Clearance", "Status"],
    shown.map((p) => [p.number, p.paymentDate, p.payee, ledgerName(ledgers, p.bankLedgerId), p.categoryLedgerId ? ledgerName(ledgers, p.categoryLedgerId) : "", invoices?.find((i) => i.id === p.linkedPurchaseInvoiceId)?.vendorInvoiceNumber ?? "", p.mode, p.reference, p.amount, p.clearance, p.status]));

  return (
    <div className="space-y-6">
      {confirmDialog}
      <Header
        title="Bank Payments"
        description="Record cash and bank payments, including purchase invoice settlements."
        action={<button className={button} onClick={() => { setError(""); setEditing(fresh()); }}><Plus className="w-4" />New Payment</button>}
      />
      <ErrorBanner error={loadError} what="bank payments" onRetry={() => refetch()} />
      {!!payments?.length && (
        <ListToolbar filters={filters} count={shown.length} total={payments.length} placeholder="Search number, payee, reference" onExport={exportRows}
          selects={[
            { key: "status", label: "All statuses", options: [["draft", "Draft"], ["posted", "Posted"], ["cancelled", "Cancelled"]] },
            { key: "clearance", label: "Any clearance", options: [["Pending", "Pending"], ["Cleared", "Cleared"]] },
            { key: "mode", label: "Any mode", options: MODES.map((m): [string, string] => [m, m]) },
          ]} />
      )}
      {isLoading && <TableSkeleton cols={8} />}
      {!!shown.length && (
        <Table headers={["Number", "Date", "Payee", "Account", "Category", "Invoice", "Mode", "Amount", "Clearance", "Status", "Actions"]}>
          <>
            {shown.map((p) => (
              <tr key={p.id}>
                <td className="nowrap font-medium">{p.number}</td>
                <td className="nowrap">{fmtDate(p.paymentDate)}</td>
                <td className="nowrap">{p.payee}</td>
                <td className="nowrap">{ledgerName(ledgers, p.bankLedgerId)}</td>
                <td>{p.categoryLedgerId ? ledgerName(ledgers, p.categoryLedgerId) : "—"}</td>
                <td>{invoices?.find((i) => i.id === p.linkedPurchaseInvoiceId)?.vendorInvoiceNumber || "—"}</td>
                <td className="nowrap">{p.mode}</td>
                <td className="num">{money(Number(p.amount))}</td>
                <td>
                  <button className="hover:underline disabled:opacity-50" title="Click to toggle" disabled={rowBusy} onClick={() => { const next = p.clearance === "Cleared" ? "Pending" : "Cleared"; act(() => setClearance.mutateAsync({ id: p.id, clearance: next }), `${p.number} marked ${next.toLowerCase()}`, "Could not update clearance"); }}>
                    <Status value={p.clearance} />
                  </button>
                </td>
                <td><Status value={p.status} /></td>
                <td className="acts">
                  {p.status === "draft" && (
                    <>
                      <button className={secondary} disabled={rowBusy} onClick={() => edit(p)}>Edit</button>
                      <button className={secondary} disabled={rowBusy} onClick={() => confirm({ title: "Post this payment?", message: `Posting ${p.number} credits the bank account and cannot be edited afterwards.`, confirmLabel: "Post payment", onConfirm: () => act(() => postPayment.mutateAsync(p.id), `Bank payment ${p.number} posted`, "Could not post bank payment") })}>Post</button>
                      <button className={secondary} disabled={rowBusy} onClick={() => confirm({ title: "Delete this draft?", message: `Draft ${p.number} will be removed. No ledger is affected.`, confirmLabel: "Delete draft", onConfirm: () => act(() => cancelPayment.mutateAsync({ id: p.id }), `Draft ${p.number} deleted`, "Could not delete bank payment") })}>Delete</button>
                    </>
                  )}
                  {p.status === "posted" && <button className={secondary} disabled={rowBusy} onClick={() => confirm({ title: "Cancel this payment?", message: `${p.number} will be cancelled and its ledger entries reversed.`, confirmLabel: "Cancel payment", onConfirm: () => act(() => cancelPayment.mutateAsync({ id: p.id, reason: "Cancelled from Bank Payments register" }), `Bank payment ${p.number} cancelled`, "Could not cancel bank payment") })}>Cancel</button>}
                </td>
              </tr>
            ))}
          </>
        </Table>
      )}
      {!isLoading && !!payments?.length && !shown.length && <NoResults onClear={filters.clear} />}
      {!isLoading && !loadError && !payments?.length && <Empty text="Record a payment to update cash, bank, and payable balances." />}
      {editing && (
        <Modal
          onClose={() => setEditing(null)}
          title="Bank payment"
          description="Record the payee, settlement details, and bank clearance status."
          documentNumber={editing.number}
          icon={<Landmark className="h-5 w-5" />}
          value={editing}
          onSubmit={() => save(false)}
          footer={
            <DialogFooter
              message="Posting credits the selected cash or bank account. Ctrl+Enter saves a draft." error={error} busy={busy}
              secondaryLabel="Save as draft" primaryLabel="Post payment"
              onSecondary={() => save(false)} onPrimary={() => save(true)}
            />
          }
        >
          <div className="space-y-5">
            <Section title="Payment details" description="Choose where the payment comes from and how it should be classified.">
              <div className="grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2 lg:grid-cols-3">
                <Field label="Payment date"><input type="date" className={input} value={editing.date} onChange={(e) => setEditing({ ...editing, date: e.target.value })} /></Field>
                <Field label="Payee"><input data-autofocus className={input} value={editing.payee} onChange={(e) => setEditing({ ...editing, payee: e.target.value })} /></Field>
                <Field label="Bank account">
                  <select className={input} value={editing.bankLedgerId} onChange={(e) => setEditing({ ...editing, bankLedgerId: e.target.value })}>
                    {bankLedgers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </Field>
                <Field label="Purpose / category">
                  <select className={input} disabled={Boolean(editing.linkedInvoiceId)} value={editing.linkedInvoiceId ? payableLedgerId : editing.categoryLedgerId} onChange={(e) => setEditing({ ...editing, categoryLedgerId: e.target.value })}>
                    {categoryLedgers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </Field>
                <Field label="Linked purchase invoice">
                  <select className={input} value={editing.linkedInvoiceId} onChange={(e) => setEditing({ ...editing, linkedInvoiceId: e.target.value })}>
                    <option value="">None</option>
                    {openInvoices.map((i) => <option key={i.id} value={i.id}>{i.vendorInvoiceNumber} · {i.vendor} · {money(i.outstanding)}</option>)}
                  </select>
                </Field>
                <Field label="Mode">
                  <select className={input} value={editing.mode} onChange={(e) => setEditing({ ...editing, mode: e.target.value })}>
                    {MODES.map((x) => <option key={x}>{x}</option>)}
                  </select>
                </Field>
                <Field label="Reference"><input className={input} value={editing.reference} onChange={(e) => setEditing({ ...editing, reference: e.target.value })} /></Field>
                <Field label="Amount"><input type="number" className={input} value={editing.amount || ""} onChange={(e) => setEditing({ ...editing, amount: Number(e.target.value) })} /></Field>
              </div>
            </Section>
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <Section title="Narration" description="Optional note for the approver and bank reconciliation.">
                <textarea className={textarea} placeholder="What is this payment for?" value={editing.narration} onChange={(e) => setEditing({ ...editing, narration: e.target.value })} />
              </Section>
              <section className="rounded-2xl border border-[#DED8CC] bg-[#F4F1EA] p-5">
                <div className="text-xs font-bold uppercase tracking-wider text-gray-500">Payment summary</div>
                <div className="mt-4 text-xs text-gray-500">Amount to post</div>
                <div className="mt-1 font-serif text-3xl font-bold tracking-tight text-gray-950">{money(editing.amount)}</div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-gray-600">{ledgerName(ledgers, editing.bankLedgerId)}</span>
                </div>
              </section>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default BankPaymentsPage;
