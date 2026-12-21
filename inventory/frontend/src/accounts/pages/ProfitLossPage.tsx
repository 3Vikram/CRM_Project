import { useState } from "react";
import { Download } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { exportCsv, money, today } from "@/accounts/lib/accounting";
import { useProfitLoss } from "@/accounts/lib/queries/accounting";
import { Card, Empty, ErrorBanner, Field, Header, Table, TableSkeleton, button, input } from "@/accounts/components/page-kit";

export function ProfitLossPage() {
  const { companyId } = useAccounting();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState(today());
  const { data: p, isLoading, error, refetch } = useProfitLoss(companyId, start || undefined, end);
  const shownRows = (p?.rows ?? []).filter((r) => Number(r.amount) !== 0);
  return (
    <div className="space-y-6">
      <Header
        title="Profit & Loss"
        description="Income and expense statement from posted transactions."
        action={
          <button className={button} disabled={!p?.rows.length} onClick={() => p && exportCsv("profit-loss.csv", ["Account", "Type", "Amount"], p.rows.map((r) => [r.name, r.nature, r.amount]))}>
            <Download className="w-4" />Export CSV
          </button>
        }
      />
      <div className="grid max-w-md gap-3 sm:grid-cols-2">
        <Field label="From"><input type="date" className={input} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="To"><input type="date" className={input} value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      </div>
      <ErrorBanner error={error} what="profit & loss" onRetry={() => refetch()} />
      {isLoading && <TableSkeleton cols={3} rows={5} />}
      {p && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Card title="Total income" value={money(Number(p.totals.income))} />
            <Card title="Total expenses" value={money(Number(p.totals.expenses))} />
            <Card title={Number(p.totals.profit) >= 0 ? "Net profit" : "Net loss"} value={money(Number(p.totals.profit))} />
          </div>
          {!!shownRows.length && <Table headers={["Account", "Type", "Amount"]}>
            <>
              {shownRows.map((r) => (
                <tr key={r.ledgerId}><td>{r.name}</td><td className="capitalize">{r.nature}</td><td className="num">{money(Number(r.amount))}</td></tr>
              ))}
            </>
          </Table>}
          {!shownRows.length && <Empty text="Post income or expense transactions to generate P & L." />}
        </>
      )}
    </div>
  );
}

export default ProfitLossPage;
