import { useMemo } from "react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { exportCsv, fmtDate, money } from "@/accounts/lib/accounting";
import { filterRows } from "@/accounts/lib/list-utils";
import { useLedgerReport, useLedgers } from "@/accounts/lib/queries/accounting";
import { Card, Empty, ErrorBanner, Field, Header, ListToolbar, NoResults, Table, TableSkeleton, input, useListFilters } from "@/accounts/components/page-kit";

export function LedgerPage() {
  const { companyId } = useAccounting();
  const { data: ledgers } = useLedgers(companyId);
  const filters = useListFilters([], ["ledger"]);
  const { ledger: ledgerId, from, to } = filters.f;
  // the date range goes to the server (it computes running balances); the text search is client-side
  const { data: report, isLoading, error, refetch } = useLedgerReport(companyId, ledgerId, from || undefined, to || "9999-12-31");
  const all = report?.rows ?? [];
  const rows = useMemo(() => filterRows(all, { q: filters.f.q }, {
    search: (x) => `${x.narration} ${x.voucherNarration} ${x.party} ${x.voucherNumber} ${x.invoiceReference ?? ""} ${x.externalReference ?? ""}`,
  }), [all, filters.f.q]);
  const debit = rows.reduce((s, x) => s + Number(x.debit), 0);
  const credit = rows.reduce((s, x) => s + Number(x.credit), 0);
  const exportRows = () => exportCsv("ledger.csv",
    ["Date", "Source", "Reference", "Party", "Narration", "Debit", "Credit", "Balance"],
    rows.map((x) => [x.voucherDate, x.source, x.invoiceReference || x.externalReference || x.voucherNumber, x.party, x.narration, x.debit, x.credit, x.runningBalance]));

  return (
    <div className="space-y-6">
      <Header title="Ledger" description="Trace posted transactions by account." />
      <ListToolbar filters={filters} count={rows.length} total={all.length} placeholder="Search narration, party, voucher no." onExport={ledgerId ? exportRows : undefined}>
        <Field label="Account">
          <select className={`${input} !mt-1 !h-9 min-w-[12rem]`} value={ledgerId} onChange={(e) => filters.set("ledger", e.target.value)}>
            <option value="">Select an account</option>
            {ledgers?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
      </ListToolbar>
      {!ledgerId && <Empty text="Select an account to view its ledger." />}
      {ledgerId && <ErrorBanner error={error} what="the ledger" onRetry={() => refetch()} />}
      {ledgerId && isLoading && <TableSkeleton cols={8} />}
      {ledgerId && !isLoading && !error && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card title="Total debit" value={money(debit)} />
            <Card title="Total credit" value={money(credit)} />
            <Card title="Closing balance" value={money(debit - credit)} />
          </div>
          {!!rows.length && <Table headers={["Date", "Source", "Reference", "Party", "Narration", "Debit", "Credit", "Running balance"]}>
            <>
              {rows.map((x, i) => (
                <tr key={i}>
                  <td className="nowrap">{fmtDate(x.voucherDate)}</td>
                  <td>{x.source}</td>
                  <td>{x.invoiceReference || x.externalReference || x.voucherNumber}</td>
                  <td>{x.party}</td>
                  <td>{x.narration || x.voucherNarration}</td>
                  <td className="num">{money(Number(x.debit))}</td>
                  <td className="num">{money(Number(x.credit))}</td>
                  <td className="num">{money(Number(x.runningBalance))}</td>
                </tr>
              ))}
            </>
          </Table>}
          {!rows.length && !!all.length && <NoResults onClear={filters.clear} />}
          {!all.length && <Empty text="Post an invoice, voucher, or payment to see ledger entries." />}
        </>
      )}
    </div>
  );
}

export default LedgerPage;
