import { purchaseInvoiceTotals } from "@accounts-shared";
import { useMemo, useRef, useState } from "react";
import { Plus, ReceiptText, Trash2 } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { errMessage, useToast } from "@/accounts/components/toaster";
import { exportCsv, fmtDate, money, today } from "@/accounts/lib/accounting";
import { addDays, filterRows, nextNumber } from "@/accounts/lib/list-utils";
import { useConfirm } from "@/accounts/components/confirm";
import {
  type Ledger,
  type PurchaseInvoice,
  type PurchaseInvoiceInput,
  useCancelPurchaseInvoice,
  useCreatePurchaseInvoice,
  useLedgers,
  usePostPurchaseInvoice,
  usePurchaseInvoices,
  useUpdatePurchaseInvoice,
} from "@/accounts/lib/queries/accounting";
import { DialogFooter, Empty, ErrorBanner, Field, Header, ListToolbar, Modal, NoResults, Section, Status, Table, TableSkeleton, button, input, secondary, textarea, useListFilters } from "@/accounts/components/page-kit";

type EditablePurchaseLine = { key: string; description: string; quantity: number; rate: number; gstRate: number; ledgerId: string };
const newPurchaseLine = (defaultLedgerId = ""): EditablePurchaseLine => ({ key: Math.random().toString(36).slice(2), description: "", quantity: 1, rate: 0, gstRate: 18, ledgerId: defaultLedgerId });
type EditablePurchaseInvoice = {
  id?: string; number: string; vendor: string; vendorGstin: string; vendorInvoiceNumber: string;
  invoiceDate: string; dueDate: string; taxMode: "intra" | "inter" | "none"; notes: string; lines: EditablePurchaseLine[];
};

// same math as the server's posting engine
const purchaseTotals = purchaseInvoiceTotals;

const isOverdue = (x: PurchaseInvoice) => x.status === "posted" && x.outstanding > 0.005 && !!x.dueDate && x.dueDate < today();

export function PurchaseInvoicePage() {
  const { companyId } = useAccounting();
  const toast = useToast();
  const { data: ledgers } = useLedgers(companyId);
  const { data: invoices, isLoading, error: loadError, refetch } = usePurchaseInvoices(companyId);
  const createInvoice = useCreatePurchaseInvoice(companyId);
  const updateInvoice = useUpdatePurchaseInvoice(companyId);
  const postInvoice = usePostPurchaseInvoice(companyId);
  const cancelInvoice = useCancelPurchaseInvoice(companyId);
  const [editing, setEditing] = useState<EditablePurchaseInvoice | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const filters = useListFilters(["status", "pay", "due"]);
  const expenseLedgers = ledgers?.filter((l) => l.nature === "expense") ?? [];
  const rowBusy = postInvoice.isPending || cancelInvoice.isPending;

  const shown = useMemo(() => filterRows(invoices ?? [], filters.f, {
    search: (x) => `${x.number} ${x.vendor} ${x.vendorInvoiceNumber}`,
    date: (x) => x.invoiceDate,
    facets: { status: (x) => x.status, pay: (x) => x.paymentStatus ?? "", due: (x) => (isOverdue(x) ? "overdue" : "") },
  }), [invoices, filters.f]);

  const fresh = (): EditablePurchaseInvoice => ({
    number: nextNumber(invoices?.map((i) => i.number) ?? [], "PI"), vendor: "", vendorGstin: "",
    vendorInvoiceNumber: "", invoiceDate: today(), dueDate: addDays(today(), 30), taxMode: "intra", notes: "",
    lines: [newPurchaseLine(expenseLedgers.find((l) => l.name === "Purchases")?.id)],
  });
  const edit = (x: PurchaseInvoice) => {
    setError("");
    setEditing({
      id: x.id, number: x.number, vendor: x.vendor, vendorGstin: x.vendorGstin ?? "", vendorInvoiceNumber: x.vendorInvoiceNumber,
      invoiceDate: x.invoiceDate, dueDate: x.dueDate ?? "", taxMode: x.taxMode, notes: x.notes,
      lines: x.lines.map((l) => ({ key: l.id, description: l.description, quantity: l.quantity, rate: l.rate, gstRate: l.gstRate, ledgerId: l.ledgerId })),
    });
  };
  const act = (run: () => Promise<unknown>, done: string, fail: string) => run().then(() => toast.success(done), (err) => toast.error(errMessage(err, fail)));

  const save = async (post: boolean) => {
    if (!editing || busy) return;
    if (!editing.vendor.trim() || !editing.vendorInvoiceNumber.trim() || !editing.invoiceDate) {
      setError("Vendor, supplier invoice number and invoice date are required.");
      return;
    }
    if (!editing.lines.length || editing.lines.some((l) => !l.ledgerId || !l.description.trim() || l.quantity <= 0 || l.rate <= 0)) {
      setError("Add at least one valid line with an account, positive quantity and rate.");
      return;
    }
    const input: PurchaseInvoiceInput = {
      number: editing.number, vendor: editing.vendor, vendorGstin: editing.vendorGstin || undefined,
      vendorInvoiceNumber: editing.vendorInvoiceNumber, invoiceDate: editing.invoiceDate, dueDate: editing.dueDate || undefined,
      taxMode: editing.taxMode, notes: editing.notes,
      lines: editing.lines.map((l) => ({ description: l.description, quantity: l.quantity, rate: l.rate, gstRate: l.gstRate, ledgerId: l.ledgerId })),
    };
    setBusy(true);
    setError("");
    try {
      const saved = editing.id ? await updateInvoice.mutateAsync({ id: editing.id, input }) : await createInvoice.mutateAsync(input);
      if (post) await postInvoice.mutateAsync(saved.id);
      toast.success(`Purchase invoice ${saved.number} ${post ? "posted" : editing.id ? "updated" : "saved as draft"}`);
      setEditing(null);
    } catch (err) {
      const message = errMessage(err, "Could not save purchase invoice");
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const exportRows = () => exportCsv("purchase-invoices.csv",
    ["Number", "Vendor invoice", "Vendor", "Date", "Due", "Total", "Paid", "Outstanding", "Payment", "Status"],
    shown.map((x) => [x.number, x.vendorInvoiceNumber, x.vendor, x.invoiceDate, x.dueDate ?? "", x.totals.total, x.paidAmount, x.outstanding, x.paymentStatus ?? "", x.status]));

  return (
    <div className="space-y-6">
      {confirmDialog}
      <Header
        title="Purchase Invoice"
        description="Record vendor bills and post payable expenses."
        action={<button className={button} onClick={() => { setError(""); setEditing(fresh()); }}><Plus className="w-4" />New Purchase Invoice</button>}
      />
      <ErrorBanner error={loadError} what="purchase invoices" onRetry={() => refetch()} />
      {!!invoices?.length && (
        <ListToolbar filters={filters} count={shown.length} total={invoices.length} placeholder="Search number, vendor, vendor invoice no." onExport={exportRows}
          selects={[
            { key: "status", label: "All statuses", options: [["draft", "Draft"], ["posted", "Posted"], ["cancelled", "Cancelled"]] },
            { key: "pay", label: "Any payment", options: [["Unpaid", "Unpaid"], ["Partially paid", "Partially paid"], ["Paid", "Paid"]] },
            { key: "due", label: "Any due date", options: [["overdue", "Overdue"]] },
          ]} />
      )}
      {isLoading && <TableSkeleton cols={9} />}
      {!!shown.length && (
        <Table headers={["Number", "Vendor invoice", "Vendor", "Date", "Due", "Total", "Paid", "Outstanding", "Payment", "Status", "Actions"]}>
          <>
            {shown.map((x) => (
              <tr key={x.id}>
                <td className="nowrap font-medium">{x.number}</td>
                <td>{x.vendorInvoiceNumber}</td>
                <td>{x.vendor}</td>
                <td className="nowrap">{fmtDate(x.invoiceDate)}</td>
                <td className="nowrap">{fmtDate(x.dueDate)}{isOverdue(x) && <span className="ml-2"><Status value="overdue" /></span>}</td>
                <td className="num">{money(x.totals.total)}</td>
                <td className="num">{money(x.paidAmount)}</td>
                <td className="num">{money(x.outstanding)}</td>
                <td>{x.paymentStatus ? <Status value={x.paymentStatus} /> : "—"}</td>
                <td><Status value={x.status} /></td>
                <td className="acts">
                  {x.status === "draft" && (
                    <>
                      <button className={secondary} disabled={rowBusy} onClick={() => edit(x)}>Edit</button>
                      <button className={secondary} disabled={rowBusy} onClick={() => confirm({ title: "Post this invoice?", message: `Posting ${x.number} creates ledger entries and payables. It can no longer be edited.`, confirmLabel: "Post invoice", onConfirm: () => act(() => postInvoice.mutateAsync(x.id), `Purchase invoice ${x.number} posted`, "Could not post purchase invoice") })}>Post</button>
                      <button className={secondary} disabled={rowBusy} onClick={() => confirm({ title: "Delete this draft?", message: `Draft ${x.number} will be removed. No ledger is affected.`, confirmLabel: "Delete draft", onConfirm: () => act(() => cancelInvoice.mutateAsync({ id: x.id }), `Draft ${x.number} deleted`, "Could not delete purchase invoice") })}>Delete</button>
                    </>
                  )}
                  {x.status === "posted" && <button className={secondary} disabled={rowBusy} onClick={() => confirm({ title: "Cancel this invoice?", message: `${x.number} will be cancelled and its ledger entries reversed.`, confirmLabel: "Cancel invoice", onConfirm: () => act(() => cancelInvoice.mutateAsync({ id: x.id, reason: "Cancelled from Purchase Invoice register" }), `Purchase invoice ${x.number} cancelled`, "Could not cancel purchase invoice") })}>Cancel</button>}
                </td>
              </tr>
            ))}
          </>
        </Table>
      )}
      {!isLoading && !!invoices?.length && !shown.length && <NoResults onClear={filters.clear} />}
      {!isLoading && !loadError && !invoices?.length && <Empty text="Create a purchase invoice to track vendor bills and payables." />}
      {editing && (
        <Modal
          onClose={() => setEditing(null)}
          title="Purchase invoice"
          description="Capture the supplier bill, GST treatment, and expense lines before posting."
          documentNumber={editing.number}
          icon={<ReceiptText className="h-5 w-5" />}
          value={editing}
          onSubmit={() => save(false)}
          footer={
            <DialogFooter
              message="Posting updates purchases, GST, and accounts payable. Ctrl+Enter saves a draft." error={error} busy={busy}
              secondaryLabel="Save as draft" primaryLabel="Post invoice"
              onSecondary={() => save(false)} onPrimary={() => save(true)}
            />
          }
        >
          <InvoiceForm value={editing} setValue={setEditing} expenseLedgers={expenseLedgers} />
        </Modal>
      )}
    </div>
  );
}

function InvoiceForm({ value, setValue, expenseLedgers }: { value: EditablePurchaseInvoice; setValue: (x: EditablePurchaseInvoice) => void; expenseLedgers: Ledger[] }) {
  const t = purchaseTotals(value.lines, value.taxMode);
  const set = <K extends keyof EditablePurchaseInvoice>(k: K, v: EditablePurchaseInvoice[K]) => setValue({ ...value, [k]: v });
  // Due date follows invoice date + 30 days until the user edits it (or when editing a saved invoice).
  const dueEdited = useRef(Boolean(value.id));
  const setInvoiceDate = (d: string) => setValue({ ...value, invoiceDate: d, ...(dueEdited.current ? {} : { dueDate: addDays(d, 30) }) });
  const line = (index: number, changes: Partial<EditablePurchaseLine>) => setValue({ ...value, lines: value.lines.map((l, i) => (i === index ? { ...l, ...changes } : l)) });
  return (
    <div className="space-y-5">
      <Section title="Invoice details" description="Supplier identity, source invoice, dates, and tax treatment.">
        <div className="grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2 lg:grid-cols-3">
          <Field label="Purchase invoice number"><input className={input} value={value.number} onChange={(e) => set("number", e.target.value)} /></Field>
          <Field label="Vendor"><input data-autofocus className={input} value={value.vendor} onChange={(e) => set("vendor", e.target.value)} /></Field>
          <Field label="Vendor GSTIN"><input className={input} value={value.vendorGstin} onChange={(e) => set("vendorGstin", e.target.value)} /></Field>
          <Field label="Supplier invoice number"><input className={input} value={value.vendorInvoiceNumber} onChange={(e) => set("vendorInvoiceNumber", e.target.value)} /></Field>
          <Field label="Invoice date"><input type="date" className={input} value={value.invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} /></Field>
          <Field label="Due date"><input type="date" className={input} value={value.dueDate} onChange={(e) => { dueEdited.current = true; set("dueDate", e.target.value); }} /></Field>
          <Field label="Tax mode">
            <select className={input} value={value.taxMode} onChange={(e) => set("taxMode", e.target.value as EditablePurchaseInvoice["taxMode"])}>
              <option value="intra">Intra-state (CGST + SGST)</option>
              <option value="inter">Inter-state (IGST)</option>
              <option value="none">No GST</option>
            </select>
          </Field>
        </div>
      </Section>
      <Section
        title="Expense lines"
        description={`${value.lines.length} ${value.lines.length === 1 ? "line" : "lines"} on this invoice`}
        action={<button className={secondary} onClick={() => setValue({ ...value, lines: [...value.lines, newPurchaseLine()] })}><Plus className="h-4 w-4" />Add line</button>}
      >
        <div className="overflow-auto rounded-xl border border-[#E7E2D8]">
          <table className="min-w-[860px] w-full text-sm">
            <thead className="bg-[#F6F3ED] text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-3 py-3">Description</th>
                <th className="px-3 py-3">Account</th>
                <th className="px-3 py-3 text-right">Qty</th>
                <th className="px-3 py-3 text-right">Rate</th>
                <th className="px-3 py-3 text-right">GST %</th>
                <th className="w-14 px-3 py-3" />
              </tr>
            </thead>
            <tbody>
              {value.lines.map((l, i) => (
                <tr className="border-t border-[#EEEAE2] bg-white" key={l.key}>
                  <td className="px-3 pb-3 pt-1.5"><input className={input} value={l.description} onChange={(e) => line(i, { description: e.target.value })} /></td>
                  <td className="px-3 pb-3 pt-1.5">
                    <select className={input} value={l.ledgerId} onChange={(e) => line(i, { ledgerId: e.target.value })}>
                      <option value="">Select account</option>
                      {expenseLedgers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </td>
                  <td className="px-3 pb-3 pt-1.5"><input type="number" className={`${input} text-right tabular-nums`} value={l.quantity} onChange={(e) => line(i, { quantity: Number(e.target.value) })} /></td>
                  <td className="px-3 pb-3 pt-1.5"><input type="number" className={`${input} text-right tabular-nums`} value={l.rate} onChange={(e) => line(i, { rate: Number(e.target.value) })} /></td>
                  <td className="px-3 pb-3 pt-1.5"><input type="number" className={`${input} text-right tabular-nums`} value={l.gstRate} onChange={(e) => line(i, { gstRate: Number(e.target.value) })} /></td>
                  <td className="px-2 pb-3 pt-1.5 text-center">
                    <button aria-label="Remove invoice line" className="mt-1.5 inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 transition hover:bg-red-50 hover:text-red-600"
                      onClick={() => setValue({ ...value, lines: value.lines.filter((_, n) => n !== i) })}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <div className="grid gap-4 lg:grid-cols-[1fr_420px]">
        <Section title="Notes / narration" description="Optional context for approval and audit history.">
          <textarea className={textarea} placeholder="Add payment terms, delivery notes, or internal context..." value={value.notes} onChange={(e) => set("notes", e.target.value)} />
        </Section>
        <section className="rounded-2xl border border-[#DED8CC] bg-[#F4F1EA] p-5">
          <div className="text-xs font-bold uppercase tracking-wider text-gray-500">Invoice summary</div>
          <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 text-sm">
            <div className="text-gray-500">Taxable value</div><div className="text-right font-semibold tabular-nums">{money(t.taxable)}</div>
            <div className="text-gray-500">CGST</div><div className="text-right font-semibold tabular-nums">{money(t.cgst)}</div>
            <div className="text-gray-500">SGST</div><div className="text-right font-semibold tabular-nums">{money(t.sgst)}</div>
            <div className="text-gray-500">IGST</div><div className="text-right font-semibold tabular-nums">{money(t.igst)}</div>
          </div>
          <div className="mt-4 flex items-end justify-between border-t border-[#D8D1C3] pt-4">
            <div>
              <div className="text-xs font-medium text-gray-500">Grand total</div>
              <div className="mt-1 font-serif text-2xl font-bold text-gray-950">{money(t.total)}</div>
            </div>
            <div className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-gray-600">GST {money(t.gst)}</div>
          </div>
        </section>
      </div>
    </div>
  );
}

export default PurchaseInvoicePage;
