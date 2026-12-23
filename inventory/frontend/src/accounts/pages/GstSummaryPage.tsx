import { useState } from "react";
import { Download } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { exportCsv, money, today } from "@/accounts/lib/accounting";
import { useGstSummary, type GstRow } from "@/accounts/lib/queries/admin";
import { Empty, Field, Header, button, input } from "@/accounts/components/page-kit";

/** Indian financial year (Apr-Mar) containing `date`. */
export function currentFy(date: string) {
  const y = Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 4 ? 1 : 0);
  return { from: `${y}-04-01`, to: `${y + 1}-03-31` };
}
const COLS: [string, keyof GstRow][] = [
  ["Outward taxable", "outwardTaxable"], ["CGST", "outputCgst"], ["SGST", "outputSgst"], ["IGST", "outputIgst"], ["Output tax", "outputTax"],
  ["Inward taxable", "inwardTaxable"], ["CGST", "inputCgst"], ["SGST", "inputSgst"], ["IGST", "inputIgst"], ["Input tax", "inputTax"], ["Net payable", "netPayable"],
];
const monthName = (m: string) => (/^\d{4}-\d{2}$/.test(m) ? new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" }) : m);

export default function GstSummaryPage() {
  const { companyId } = useAccounting();
  const [range, setRange] = useState(() => currentFy(today()));
  const { data, isLoading, isError, error } = useGstSummary(companyId, range.from, range.to);
  const th = "px-3 py-2.5 text-right";
  return (
    <div className="space-y-6">
      <Header title="GST Summary" description="Output tax on issued sale invoices against input tax on posted purchase invoices, by month."
        action={<button className={button} disabled={!data} onClick={() => data && exportCsv("gst-summary.csv", ["Month", "Outward taxable", "Output CGST", "Output SGST", "Output IGST", "Output tax", "Inward taxable", "Input CGST", "Input SGST", "Input IGST", "Input tax", "Net payable"], [...data.rows, data.totals].map((r) => [monthName(r.month), ...COLS.map(([, k]) => r[k])]))}><Download className="w-4" />Export CSV</button>} />
      <div className="grid max-w-md gap-3 sm:grid-cols-2">
        <Field label="From"><input type="date" className={input} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
        <Field label="To"><input type="date" className={input} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
      </div>
      {isLoading && <Empty text="Loading GST summary…" />}
      {isError && <Empty text={error instanceof Error ? error.message : "Could not load the GST summary"} />}
      {data && (
        <div className="overflow-auto rounded-2xl border border-[#E7E2D8] bg-white shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
          <table className="acc-table min-w-full text-left text-sm">
            <thead className="bg-[#F6F3ED] font-semibold uppercase text-gray-500">
              <tr><th rowSpan={2}>Month</th><th colSpan={5} className="text-center">Outward (sales)</th><th colSpan={5} className="text-center">Inward (purchases)</th><th rowSpan={2} className={th}>Net payable</th></tr>
              <tr>{COLS.slice(0, 10).map(([h], i) => <th key={i} className={th}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE6]">
              {[...data.rows, data.totals].map((r, i, all) => (
                <tr key={r.month} className={i === all.length - 1 ? "bg-[#F6F3ED] font-bold" : ""}>
                  <td className="nowrap">{monthName(r.month)}</td>
                  {COLS.map(([, k]) => <td key={k} className="num">{money(Number(r[k]))}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
