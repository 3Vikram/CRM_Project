import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Ban, Download, Eye, FileMinus, FileText, IndianRupee, Printer } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { Toast } from "@/components/toast";
import { exportCsv, fmtDate, money, today } from "@/accounts/lib/accounting";
import { useConfirm } from "@/accounts/components/confirm";
import { filterInvoices, isOverdue } from "@/accounts/lib/receivables";
import { type SalesInvoice, useCancelSalesInvoice, useSalesInvoice, useSalesInvoices } from "@/accounts/lib/queries/sales-invoices";
import { InvoicePreview } from "@/accounts/components/sale-invoice/preview/InvoicePreview";
import { Empty, Header, Modal, Status, Table, button, input, rowActionError, secondary } from "@/accounts/components/page-kit";

const asOf = today();

export function SaleInvoicesPage() {
  const { companyId } = useAccounting();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: invoices, isLoading } = useSalesInvoices(companyId);
  const cancelInvoice = useCancelSalesInvoice();
  // The list omits each invoice's full draft; View/Print fetch the single invoice first.
  const [viewId, setViewId] = useState<string | undefined>();
  const [printId, setPrintId] = useState<string | undefined>();
  const viewing = invoices?.find((i) => i.id === viewId);
  const viewDetail = useSalesInvoice(companyId, viewId);
  const printing = useSalesInvoice(companyId, printId).data;
  const [rowError, setRowError] = useState("");
  const [confirm, confirmDialog] = useConfirm();

  const filters = { q: params.get("q") ?? "", from: params.get("from") ?? "", to: params.get("to") ?? "", status: params.get("status") ?? "", payment: params.get("payment") ?? "" };
  const setParam = (k: string, v: string) => setParams((p) => { v ? p.set(k, v) : p.delete(k); return p; }, { replace: true });
  const rows = useMemo(() => filterInvoices(invoices ?? [], filters, asOf), [invoices, filters.q, filters.from, filters.to, filters.status, filters.payment]); // eslint-disable-line react-hooks/exhaustive-deps

  // Printing only that invoice: the hidden print:block copy is the sole thing the print stylesheet reveals.
  useEffect(() => {
    if (!printing) return;
    window.print();
    setPrintId(undefined);
  }, [printing]);

  const pill = (i: SalesInvoice) => isOverdue(i, asOf)
    ? <span className="inline-block rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-inset ring-red-200">Overdue</span>
    : i.paymentStatus ? <Status value={i.paymentStatus} /> : <span className="text-gray-400">—</span>;

  const exportRows = () => exportCsv("sale-invoices.csv",
    ["Number", "Date", "Due", "Buyer", "Total", "Paid", "Credited", "Outstanding", "Payment", "Status"],
    rows.map((i) => [i.invoiceNumber, i.invoiceDate, i.dueDate, i.buyerName, i.grandTotal, i.paidAmount, i.creditedAmount, i.outstanding, isOverdue(i, asOf) ? "Overdue" : i.paymentStatus ?? "", i.status]));

  return (
    <>
      <div data-no-print className="space-y-6">
        {rowError && <Toast message={rowError} type="error" onClose={() => setRowError("")} />}
        {confirmDialog}
        <Header
          title="Sale Invoices"
          description="Every issued and cancelled invoice, with what has been received against it."
          action={<div className="flex gap-2">
            <button className={secondary} disabled={!rows.length} onClick={exportRows}><Download className="w-4" />Export CSV</button>
            <Link className={button} to="/accounts/sale-invoice"><FileText className="w-4" />New Invoice</Link>
          </div>}
        />
        <div className="flex flex-wrap items-end gap-3">
          <input className={`${input} mt-0 max-w-xs`} placeholder="Search number or buyer" value={filters.q} onChange={(e) => setParam("q", e.target.value)} />
          <label className="text-xs text-gray-500">From<input type="date" className={`${input} mt-0`} value={filters.from} onChange={(e) => setParam("from", e.target.value)} /></label>
          <label className="text-xs text-gray-500">To<input type="date" className={`${input} mt-0`} value={filters.to} onChange={(e) => setParam("to", e.target.value)} /></label>
          <select aria-label="Status" className={`${input} mt-0 max-w-[10rem]`} value={filters.status} onChange={(e) => setParam("status", e.target.value)}>
            <option value="">All statuses</option><option value="issued">Issued</option><option value="cancelled">Cancelled</option>
          </select>
          <select aria-label="Payment" className={`${input} mt-0 max-w-[10rem]`} value={filters.payment} onChange={(e) => setParam("payment", e.target.value)}>
            <option value="">All payments</option><option value="unpaid">Unpaid</option><option value="open">Open (unpaid + partial)</option><option value="partial">Partially paid</option><option value="paid">Paid</option><option value="overdue">Overdue</option>
          </select>
        </div>
        {isLoading && <Empty text="Loading sale invoices…" />}
        {!isLoading && !!rows.length && (
          <Table headers={["Number", "Date", "Buyer", "Total", "Paid", "Credited", "Outstanding", "Payment", "Status", "Actions"]}>
            <>
              {rows.map((i) => (
                <tr key={i.id}>
                  <td>{i.invoiceNumber}</td>
                  <td className="nowrap" title={`Due ${fmtDate(i.dueDate)}`}>{fmtDate(i.invoiceDate)}</td>
                  <td>{i.buyerName}</td>
                  <td className="num">{money(Number(i.grandTotal))}</td>
                  <td className="num">{money(Number(i.paidAmount))}</td>
                  <td className="num">{money(Number(i.creditedAmount))}</td>
                  <td className="num">{money(Number(i.outstanding))}</td>
                  <td>{pill(i)}</td>
                  <td><Status value={i.status === "issued" ? "posted" : i.status} /></td>
                  <td className="acts">
                    <IconAction label="View" icon={Eye} onClick={() => setViewId(i.id)} />
                    <IconAction label="Print" icon={Printer} onClick={() => setPrintId(i.id)} />
                    {i.status === "issued" && Number(i.outstanding) > 0 && <IconAction label="Record receipt" icon={IndianRupee} onClick={() => navigate(`/accounts/receipts?invoice=${i.id}`)} />}
                    {i.status === "issued" && Number(i.outstanding) > 0 && <IconAction label="Credit note" icon={FileMinus} onClick={() => navigate(`/accounts/credit-notes?invoice=${i.id}`)} />}
                    {i.status === "issued" && <IconAction label="Cancel invoice" icon={Ban} danger onClick={() => confirm({ title: "Cancel this invoice?", message: `${i.invoiceNumber} will be marked cancelled and its ledger entries reversed.`, confirmLabel: "Cancel invoice", onConfirm: () => cancelInvoice.mutate({ id: i.id, companyId: i.companyId, reason: "Cancelled from Sale Invoices register" }, { onError: rowActionError(setRowError, "Could not cancel invoice") }) })} />}
                  </td>
                </tr>
              ))}
            </>
          </Table>
        )}
        {!isLoading && !rows.length && <Empty text={invoices?.length ? "No invoices match these filters." : "Issue an invoice to see it here."} />}
        {viewing && (
          <Modal
            onClose={() => setViewId(undefined)}
            title="Sale invoice"
            description={`${viewing.buyerName} · ${money(Number(viewing.grandTotal))} · outstanding ${money(Number(viewing.outstanding))}`}
            documentNumber={viewing.invoiceNumber}
            icon={<FileText className="h-5 w-5" />}
            footer={<div className="flex justify-end gap-2"><button className={secondary} onClick={() => { setPrintId(viewing.id); setViewId(undefined); }}>Print</button><button className={button} onClick={() => setViewId(undefined)}>Close</button></div>}
          >
            {viewDetail.data ? <InvoicePreview invoice={viewDetail.data.computed} draft={viewDetail.data.draft} /> : <Empty text={viewDetail.error ? "Could not load this invoice." : "Loading invoice…"} />}
          </Modal>
        )}
      </div>
      {printing && <div className="hidden print:block"><InvoicePreview invoice={printing.computed} draft={printing.draft} /></div>}
    </>
  );
}

export default SaleInvoicesPage;

// Five actions per row: icon-only (with tooltip + accessible name) keeps the pinned actions column narrow.
function IconAction({ label, icon: Icon, onClick, danger }: { label: string; icon: React.ComponentType<{ className?: string }>; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick}
      className={`inline-flex !w-8 items-center justify-center !px-0 rounded-lg border bg-white transition-colors ${danger ? "border-red-200 text-red-700 hover:bg-red-50" : "border-gray-300 text-gray-700 hover:bg-gray-50"}`}>
      <Icon className="h-4 w-4" />
    </button>
  );
}
