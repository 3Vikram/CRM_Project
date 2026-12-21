import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { HandCoins, Plus } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { Toast } from "@/components/toast";
import { fmtDate, money, today } from "@/accounts/lib/accounting";
import { useConfirm } from "@/accounts/components/confirm";
import { nextNumber } from "@/accounts/lib/receivables";
import { useLedgers } from "@/accounts/lib/queries/accounting";
import { useSalesInvoices } from "@/accounts/lib/queries/sales-invoices";
import {
  type Receipt, type ReceiptInput, useCancelReceipt, useCreateReceipt, usePostReceipt, useReceipts, useSetReceiptClearance, useUpdateReceipt,
} from "@/accounts/lib/queries/receipts";
import { DialogFooter, Empty, Field, Header, Modal, Section, Status, Table, button, input, ledgerName, rowActionError, secondary, textarea } from "@/accounts/components/page-kit";

type EditableReceipt = {
  id?: string; number: string; date: string; payer: string; bankLedgerId: string; categoryLedgerId: string;
  linkedInvoiceId: string; mode: string; reference: string; amount: number; narration: string;
};

// /accounts/receipts?invoice=<id> opens a new receipt prefilled from that invoice (used by the Sale Invoices page).
export function ReceiptsPage() {
  const { companyId } = useAccounting();
  const [params, setParams] = useSearchParams();
  const { data: ledgers } = useLedgers(companyId);
  const { data: receipts, isLoading } = useReceipts(companyId);
  const { data: invoices } = useSalesInvoices(companyId);
  const createReceipt = useCreateReceipt(companyId);
  const updateReceipt = useUpdateReceipt(companyId);
  const postReceipt = usePostReceipt(companyId);
  const cancelReceipt = useCancelReceipt(companyId);
  const setClearance = useSetReceiptClearance(companyId);
  const [editing, setEditing] = useState<EditableReceipt | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState("");
  const [confirm, confirmDialog] = useConfirm();

  const q = (params.get("q") ?? "").toLowerCase();
  const status = params.get("status") ?? "";
  const setParam = (k: string, v: string) => setParams((p) => { v ? p.set(k, v) : p.delete(k); return p; }, { replace: true });

  const bankLedgers = ledgers?.filter((l) => l.name === "Cash" || l.name === "Main Bank") ?? [];
  const categoryLedgers = ledgers?.filter((l) => l.nature === "income" || l.name === "Customer Advances") ?? [];
  const receivableLedgerId = ledgers?.find((l) => l.name === "Accounts Receivable")?.id ?? "";
  const openInvoices = invoices?.filter((i) => i.status === "issued" && Number(i.outstanding) > 0) ?? [];
  const shown = receipts?.filter((r) => (!status || r.status === status) && (!q || r.number.toLowerCase().includes(q) || r.payer.toLowerCase().includes(q))) ?? [];

  const fresh = (): EditableReceipt => ({
    number: nextNumber("RC-", receipts?.map((r) => r.number) ?? []), date: today(), payer: "",
    bankLedgerId: bankLedgers.find((l) => l.name === "Main Bank")?.id ?? "", categoryLedgerId: categoryLedgers.find((l) => l.name === "Other Income")?.id ?? "",
    linkedInvoiceId: "", mode: "Bank transfer", reference: "", amount: 0, narration: "",
  });
  const edit = (r: Receipt) => {
    setError("");
    setEditing({
      id: r.id, number: r.number, date: r.receiptDate, payer: r.payer, bankLedgerId: r.bankLedgerId,
      categoryLedgerId: r.categoryLedgerId ?? "", linkedInvoiceId: r.linkedSalesInvoiceId ?? "",
      mode: r.mode, reference: r.reference, amount: Number(r.amount), narration: r.narration,
    });
  };

  const prefill = params.get("invoice");
  useEffect(() => {
    const inv = prefill ? invoices?.find((i) => i.id === prefill) : undefined;
    if (!inv || !receipts || !ledgers) return;
    setError("");
    setEditing({ ...fresh(), payer: inv.buyerName, linkedInvoiceId: inv.id, amount: Number(inv.outstanding), narration: `Receipt against ${inv.invoiceNumber}` });
    setParams((p) => { p.delete("invoice"); return p; }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill, invoices, receipts, ledgers]);

  const pickInvoice = (id: string) => {
    if (!editing) return;
    const inv = invoices?.find((i) => i.id === id);
    setEditing(inv ? { ...editing, linkedInvoiceId: id, payer: editing.payer || inv.buyerName, amount: editing.amount || Number(inv.outstanding) } : { ...editing, linkedInvoiceId: "" });
  };

  const save = async (post: boolean) => {
    if (!editing) return;
    const linked = invoices?.find((i) => i.id === editing.linkedInvoiceId);
    if (!editing.payer.trim() || editing.amount <= 0) { setError("Payer and a positive amount are required."); return; }
    if (!editing.linkedInvoiceId && !editing.categoryLedgerId) { setError("Choose a category, or link a sale invoice."); return; }
    if (linked && editing.amount > Number(linked.outstanding) + 0.005 && !editing.id) { setError("Receipt exceeds invoice outstanding amount."); return; }
    const payload: ReceiptInput = {
      number: editing.number, receiptDate: editing.date, payer: editing.payer, bankLedgerId: editing.bankLedgerId,
      categoryLedgerId: editing.linkedInvoiceId ? undefined : (editing.categoryLedgerId || undefined),
      linkedSalesInvoiceId: editing.linkedInvoiceId || undefined, mode: editing.mode, reference: editing.reference,
      amount: editing.amount, narration: editing.narration,
    };
    setBusy(true);
    setError("");
    try {
      const saved = editing.id ? await updateReceipt.mutateAsync({ id: editing.id, input: payload }) : await createReceipt.mutateAsync(payload);
      if (post) await postReceipt.mutateAsync(saved.id);
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save receipt");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {rowError && <Toast message={rowError} type="error" onClose={() => setRowError("")} />}
      {confirmDialog}
      <Header
        title="Receipts"
        description="Record money received from customers, including sale invoice settlements."
        action={<button className={button} onClick={() => { setError(""); setEditing(fresh()); }}><Plus className="w-4" />New Receipt</button>}
      />
      <div className="flex flex-wrap gap-3">
        <input className={`${input} mt-0 max-w-xs`} placeholder="Search number or payer" value={params.get("q") ?? ""} onChange={(e) => setParam("q", e.target.value)} />
        <select className={`${input} mt-0 max-w-[10rem]`} value={status} onChange={(e) => setParam("status", e.target.value)}>
          <option value="">All statuses</option>
          {["draft", "posted", "cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      {isLoading && <Empty text="Loading receipts…" />}
      {!isLoading && !!shown.length && (
        <Table headers={["Number", "Date", "Payer", "Account", "Category", "Invoice", "Mode", "Amount", "Clearance", "Status", "Actions"]}>
          <>
            {shown.map((r) => (
              <tr key={r.id}>
                <td>{r.number}</td>
                <td className="nowrap">{fmtDate(r.receiptDate)}</td>
                <td className="nowrap">{r.payer}</td>
                <td className="nowrap">{ledgerName(ledgers, r.bankLedgerId)}</td>
                <td>{r.categoryLedgerId ? ledgerName(ledgers, r.categoryLedgerId) : "—"}</td>
                <td>{invoices?.find((i) => i.id === r.linkedSalesInvoiceId)?.invoiceNumber || "—"}</td>
                <td className="nowrap">{r.mode}</td>
                <td className="num">{money(Number(r.amount))}</td>
                <td>
                  <button className="hover:underline" onClick={() => setClearance.mutate({ id: r.id, clearance: r.clearance === "Cleared" ? "Pending" : "Cleared" }, { onError: rowActionError(setRowError, "Could not update clearance") })}>
                    <Status value={r.clearance} />
                  </button>
                </td>
                <td><Status value={r.status} /></td>
                <td className="acts">
                  {r.status === "draft" && (
                    <>
                      <button className={secondary} onClick={() => edit(r)}>Edit</button>
                      <button className={secondary} onClick={() => confirm({ title: "Post this receipt?", message: `Posting ${r.number} debits the bank account and cannot be edited afterwards.`, confirmLabel: "Post receipt", onConfirm: () => postReceipt.mutate(r.id, { onError: rowActionError(setRowError, "Could not post receipt") }) })}>Post</button>
                      <button className={secondary} onClick={() => confirm({ title: "Delete this draft?", message: `Draft ${r.number} will be removed. No ledger is affected.`, confirmLabel: "Delete draft", onConfirm: () => cancelReceipt.mutate({ id: r.id }, { onError: rowActionError(setRowError, "Could not delete receipt") }) })}>Delete</button>
                    </>
                  )}
                  {r.status === "posted" && <button className={secondary} onClick={() => confirm({ title: "Cancel this receipt?", message: `${r.number} will be cancelled and its ledger entries reversed.`, confirmLabel: "Cancel receipt", onConfirm: () => cancelReceipt.mutate({ id: r.id, reason: "Cancelled from Receipts register" }, { onError: rowActionError(setRowError, "Could not cancel receipt") }) })}>Cancel</button>}
                </td>
              </tr>
            ))}
          </>
        </Table>
      )}
      {!isLoading && !shown.length && <Empty text={receipts?.length ? "No receipts match these filters." : "Record a receipt to update cash, bank, and receivable balances."} />}
      {editing && (
        <Modal
          onClose={() => setEditing(null)}
          title="Receipt"
          description="Record the payer, settlement details, and bank clearance status."
          documentNumber={editing.number}
          icon={<HandCoins className="h-5 w-5" />}
          footer={
            <DialogFooter
              message="Posting debits the selected cash or bank account." error={error} busy={busy}
              secondaryLabel="Save as draft" primaryLabel="Post receipt"
              onSecondary={() => save(false)} onPrimary={() => save(true)}
            />
          }
        >
          <div className="space-y-5">
            <Section title="Receipt details" description="Choose where the money lands and how it should be classified.">
              <div className="grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2 lg:grid-cols-3">
                <Field label="Receipt date"><input type="date" className={input} value={editing.date} onChange={(e) => setEditing({ ...editing, date: e.target.value })} /></Field>
                <Field label="Payer"><input className={input} value={editing.payer} onChange={(e) => setEditing({ ...editing, payer: e.target.value })} /></Field>
                <Field label="Bank account">
                  <select className={input} value={editing.bankLedgerId} onChange={(e) => setEditing({ ...editing, bankLedgerId: e.target.value })}>
                    {bankLedgers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </Field>
                <Field label="Linked sale invoice">
                  <select className={input} value={editing.linkedInvoiceId} onChange={(e) => pickInvoice(e.target.value)}>
                    <option value="">None</option>
                    {openInvoices.map((i) => <option key={i.id} value={i.id}>{i.invoiceNumber} · {i.buyerName} · {money(Number(i.outstanding))}</option>)}
                    {editing.linkedInvoiceId && !openInvoices.some((i) => i.id === editing.linkedInvoiceId) && <option value={editing.linkedInvoiceId}>{invoices?.find((i) => i.id === editing.linkedInvoiceId)?.invoiceNumber ?? "Linked invoice"}</option>}
                  </select>
                </Field>
                <Field label="Purpose / category">
                  <select className={input} disabled={Boolean(editing.linkedInvoiceId)} value={editing.linkedInvoiceId ? receivableLedgerId : editing.categoryLedgerId} onChange={(e) => setEditing({ ...editing, categoryLedgerId: e.target.value })}>
                    {editing.linkedInvoiceId && <option value={receivableLedgerId}>Accounts Receivable</option>}
                    {categoryLedgers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </Field>
                <Field label="Mode">
                  <select className={input} value={editing.mode} onChange={(e) => setEditing({ ...editing, mode: e.target.value })}>
                    {["Bank transfer", "UPI", "Cheque", "Cash", "Card"].map((x) => <option key={x}>{x}</option>)}
                  </select>
                </Field>
                <Field label="Reference"><input className={input} value={editing.reference} onChange={(e) => setEditing({ ...editing, reference: e.target.value })} /></Field>
                <Field label="Amount"><input type="number" className={input} value={editing.amount || ""} onChange={(e) => setEditing({ ...editing, amount: Number(e.target.value) })} /></Field>
              </div>
            </Section>
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <Section title="Narration" description="Optional note for the approver and bank reconciliation.">
                <textarea className={textarea} placeholder="What is this receipt for?" value={editing.narration} onChange={(e) => setEditing({ ...editing, narration: e.target.value })} />
              </Section>
              <section className="rounded-2xl border border-[#DED8CC] bg-[#F4F1EA] p-5">
                <div className="text-xs font-bold uppercase tracking-wider text-gray-500">Receipt summary</div>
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

export default ReceiptsPage;
