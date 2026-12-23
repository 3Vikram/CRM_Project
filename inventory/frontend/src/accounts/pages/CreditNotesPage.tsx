import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FileMinus, Plus } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { errMessage, useToast } from "@/accounts/components/toaster";
import { exportCsv, fmtDate, money, today } from "@/accounts/lib/accounting";
import { filterRows, nextNumber } from "@/accounts/lib/list-utils";
import { useConfirm } from "@/accounts/components/confirm";
import { useSalesInvoices } from "@/accounts/lib/queries/sales-invoices";
import {
  type CreditNote, type CreditNoteInput, useCancelCreditNote, useCreateCreditNote, useCreditNotes, usePostCreditNote, useUpdateCreditNote,
} from "@/accounts/lib/queries/credit-notes";
import { DialogFooter, Empty, ErrorBanner, Field, Header, ListToolbar, Modal, NoResults, Section, Status, Table, TableSkeleton, button, input, secondary, useListFilters } from "@/accounts/components/page-kit";

type EditableNote = { id?: string; number: string; date: string; invoiceId: string; reason: string; taxable: number };

// /accounts/credit-notes?invoice=<id> opens a new credit note for that invoice (used by the Sale Invoices page).
export function CreditNotesPage() {
  const { companyId } = useAccounting();
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const { data: notes, isLoading, error: loadError, refetch } = useCreditNotes(companyId);
  const { data: invoices } = useSalesInvoices(companyId);
  const createNote = useCreateCreditNote(companyId);
  const updateNote = useUpdateCreditNote(companyId);
  const postNote = usePostCreditNote(companyId);
  const cancelNote = useCancelCreditNote(companyId);
  const [editing, setEditing] = useState<EditableNote | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const filters = useListFilters(["status"]);
  const invoiceOf = (id: string) => invoices?.find((i) => i.id === id);
  const shown = useMemo(() => filterRows(notes ?? [], filters.f, {
    search: (n) => `${n.number} ${invoices?.find((i) => i.id === n.salesInvoiceId)?.invoiceNumber ?? ""} ${invoices?.find((i) => i.id === n.salesInvoiceId)?.buyerName ?? ""} ${n.reason}`,
    date: (n) => n.noteDate,
    facets: { status: (n) => n.status },
  }), [notes, invoices, filters.f]);
  const act = (run: () => Promise<unknown>, done: string, fail: string) => run().then(() => toast.success(done), (err) => toast.error(errMessage(err, fail)));

  const openInvoices = invoices?.filter((i) => i.status === "issued" && Number(i.outstanding) > 0) ?? [];
  const fresh = (): EditableNote => ({ number: nextNumber(notes?.map((n) => n.number) ?? [], "CN"), date: today(), invoiceId: "", reason: "", taxable: 0 });

  const prefill = params.get("invoice");
  useEffect(() => {
    if (!prefill || !invoices || !notes) return;
    if (invoiceOf(prefill)) { setError(""); setEditing({ ...fresh(), invoiceId: prefill }); }
    setParams((p) => { p.delete("invoice"); return p; }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill, invoices, notes]);

  // GST at the original invoice's rate and split (same arithmetic as the server, which is authoritative).
  const preview = (() => {
    const c = editing && invoiceOf(editing.invoiceId)?.computed;
    const leg = (l?: { rate: number }) => (c && l ? Math.round(editing!.taxable * l.rate) / 100 : 0);
    const cgst = leg(c?.cgst), sgst = leg(c?.sgst), igst = leg(c?.igst);
    return { cgst, sgst, igst, total: (editing?.taxable ?? 0) + cgst + sgst + igst };
  })();

  const save = async (post: boolean) => {
    if (!editing || busy) return;
    const inv = invoiceOf(editing.invoiceId);
    if (!inv) { setError("Choose the sale invoice to credit."); return; }
    if (!editing.reason.trim() || editing.taxable <= 0) { setError("A reason and a positive taxable amount are required."); return; }
    if (preview.total > Number(inv.outstanding) + 0.005 && !editing.id) { setError("Credit note exceeds the invoice outstanding amount."); return; }
    const payload: CreditNoteInput = { number: editing.number, noteDate: editing.date, salesInvoiceId: editing.invoiceId, reason: editing.reason, taxableAmount: editing.taxable };
    setBusy(true);
    setError("");
    try {
      const saved = editing.id ? await updateNote.mutateAsync({ id: editing.id, input: payload }) : await createNote.mutateAsync(payload);
      if (post) await postNote.mutateAsync(saved.id);
      toast.success(`Credit note ${saved.number} ${post ? "posted" : editing.id ? "updated" : "saved as draft"}`);
      setEditing(null);
    } catch (err) {
      const message = errMessage(err, "Could not save credit note");
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };
  const edit = (n: CreditNote) => { setError(""); setEditing({ id: n.id, number: n.number, date: n.noteDate, invoiceId: n.salesInvoiceId, reason: n.reason, taxable: Number(n.taxableAmount) }); };

  const exportRows = () => exportCsv("credit-notes.csv",
    ["Number", "Date", "Invoice", "Buyer", "Reason", "Taxable", "GST", "Total", "Status"],
    shown.map((n) => [n.number, n.noteDate, invoiceOf(n.salesInvoiceId)?.invoiceNumber ?? "", invoiceOf(n.salesInvoiceId)?.buyerName ?? "", n.reason, n.taxableAmount, Number(n.cgstAmount) + Number(n.sgstAmount) + Number(n.igstAmount), n.totalAmount, n.status]));

  return (
    <div className="space-y-6">
      {confirmDialog}
      <Header
        title="Credit Notes"
        description="Reduce what a customer owes on a sale invoice: returns, discounts and corrections."
        action={<button className={button} onClick={() => { setError(""); setEditing(fresh()); }}><Plus className="w-4" />New Credit Note</button>}
      />
      <ErrorBanner error={loadError} what="credit notes" onRetry={() => refetch()} />
      {!!notes?.length && (
        <ListToolbar filters={filters} count={shown.length} total={notes.length} placeholder="Search number, invoice, buyer, reason" onExport={exportRows}
          selects={[{ key: "status", label: "All statuses", options: [["draft", "Draft"], ["posted", "Posted"], ["cancelled", "Cancelled"]] }]} />
      )}
      {isLoading && <TableSkeleton cols={8} />}
      {!!shown.length && (
        <Table headers={["Number", "Date", "Invoice", "Buyer", "Reason", "Taxable", "GST", "Total", "Status", "Actions"]}>
          <>
            {shown.map((n) => (
              <tr key={n.id}>
                <td className="nowrap font-medium">{n.number}</td>
                <td className="nowrap">{fmtDate(n.noteDate)}</td>
                <td className="nowrap">{invoiceOf(n.salesInvoiceId)?.invoiceNumber ?? "—"}</td>
                <td>{invoiceOf(n.salesInvoiceId)?.buyerName ?? "—"}</td>
                <td>{n.reason}</td>
                <td className="num">{money(Number(n.taxableAmount))}</td>
                <td className="num">{money(Number(n.cgstAmount) + Number(n.sgstAmount) + Number(n.igstAmount))}</td>
                <td className="num">{money(Number(n.totalAmount))}</td>
                <td><Status value={n.status} /></td>
                <td className="acts">
                  {n.status === "draft" && (
                    <>
                      <button className={secondary} onClick={() => edit(n)}>Edit</button>
                      <button className={secondary} disabled={postNote.isPending} onClick={() => confirm({ title: "Post this credit note?", message: `Posting ${n.number} reduces the invoice's outstanding amount and receivables by ${money(Number(n.totalAmount))}.`, confirmLabel: "Post credit note", onConfirm: () => act(() => postNote.mutateAsync(n.id), `${n.number} posted`, "Could not post credit note") })}>Post</button>
                      <button className={secondary} disabled={cancelNote.isPending} onClick={() => confirm({ title: "Delete this draft?", message: `Draft ${n.number} will be removed. No ledger is affected.`, confirmLabel: "Delete draft", onConfirm: () => act(() => cancelNote.mutateAsync({ id: n.id }), `${n.number} deleted`, "Could not delete credit note") })}>Delete</button>
                    </>
                  )}
                  {n.status === "posted" && <button className={secondary} disabled={cancelNote.isPending} onClick={() => confirm({ title: "Cancel this credit note?", message: `${n.number} will be cancelled and its ledger entries reversed.`, confirmLabel: "Cancel credit note", onConfirm: () => act(() => cancelNote.mutateAsync({ id: n.id, reason: "Cancelled from Credit Notes register" }), `${n.number} cancelled`, "Could not cancel credit note") })}>Cancel</button>}
                </td>
              </tr>
            ))}
          </>
        </Table>
      )}
      {!isLoading && !shown.length && (notes?.length ? <NoResults onClear={filters.clear} /> : <Empty text="Raise a credit note against a sale invoice to reduce what the customer owes." />)}
      {editing && (
        <Modal
          onClose={() => setEditing(null)}
          value={editing}
          onSubmit={() => save(false)}
          title="Credit note"
          description="Credit part or all of a sale invoice. GST follows the original invoice."
          documentNumber={editing.number}
          icon={<FileMinus className="h-5 w-5" />}
          footer={
            <DialogFooter
              message="Posting debits Sales Income and Output GST, and credits Accounts Receivable." error={error} busy={busy}
              secondaryLabel="Save as draft" primaryLabel="Post credit note"
              onSecondary={() => save(false)} onPrimary={() => save(true)}
            />
          }
        >
          <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
            <Section title="Credit note details" description="Pick the invoice being reduced and the taxable value to credit.">
              <div className="grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2">
                <Field label="Credit note date"><input type="date" className={input} value={editing.date} onChange={(e) => setEditing({ ...editing, date: e.target.value })} /></Field>
                <Field label="Number"><input className={input} value={editing.number} onChange={(e) => setEditing({ ...editing, number: e.target.value })} /></Field>
                <Field label="Sale invoice">
                  <select className={input} value={editing.invoiceId} onChange={(e) => setEditing({ ...editing, invoiceId: e.target.value })}>
                    <option value="">Choose an invoice</option>
                    {openInvoices.map((i) => <option key={i.id} value={i.id}>{i.invoiceNumber} · {i.buyerName} · {money(Number(i.outstanding))}</option>)}
                    {editing.invoiceId && !openInvoices.some((i) => i.id === editing.invoiceId) && <option value={editing.invoiceId}>{invoiceOf(editing.invoiceId)?.invoiceNumber ?? "Linked invoice"}</option>}
                  </select>
                </Field>
                <Field label="Taxable amount"><input type="number" className={input} value={editing.taxable || ""} onChange={(e) => setEditing({ ...editing, taxable: Number(e.target.value) })} /></Field>
                <div className="md:col-span-2"><Field label="Reason"><input className={input} placeholder="Returned goods, discount, billing correction…" value={editing.reason} onChange={(e) => setEditing({ ...editing, reason: e.target.value })} /></Field></div>
              </div>
            </Section>
            <section className="rounded-2xl border border-[#DED8CC] bg-[#F4F1EA] p-5 text-sm">
              <div className="text-xs font-bold uppercase tracking-wider text-gray-500">Credit summary</div>
              <dl className="mt-3 space-y-1.5">
                {([["Taxable", editing.taxable], ["CGST", preview.cgst], ["SGST", preview.sgst], ["IGST", preview.igst]] as const).filter(([l, v]) => l === "Taxable" || v > 0).map(([l, v]) => (
                  <div key={l} className="flex justify-between"><dt className="text-gray-500">{l}</dt><dd className="tabular-nums">{money(v)}</dd></div>
                ))}
              </dl>
              <div className="mt-4 text-xs text-gray-500">Total credit</div>
              <div className="mt-1 font-serif text-3xl font-bold tracking-tight text-gray-950">{money(preview.total)}</div>
              {invoiceOf(editing.invoiceId) && <div className="mt-3 text-xs text-gray-500">Invoice outstanding {money(Number(invoiceOf(editing.invoiceId)!.outstanding))}</div>}
            </section>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default CreditNotesPage;
