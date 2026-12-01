import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAccounting } from '@/accounts/components/accounting-context'
import { money, today } from '@/accounts/lib/accounting'
import { useDashboard } from '@/accounts/lib/queries/accounting'

const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', style: 'currency', currency: 'INR', maximumFractionDigits: 1 })
const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)']
const card = 'rounded-2xl border border-[#E7E2D8] bg-white p-4 shadow-[0_1px_2px_rgba(28,25,23,0.04)] sm:p-5'
const tooltipStyle = { borderRadius: 8, borderColor: '#EFECE5', fontSize: 12 }
const axis = { fontSize: 11, fill: '#6b7280' }

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'ok' | 'bad' }) {
  const color = tone === 'bad' ? 'text-red-700' : tone === 'ok' ? 'text-emerald-700' : 'text-gray-900'
  return (
    <div className={card} data-testid={`kpi-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</div>
      <div className={`mt-1.5 text-2xl font-bold ${color}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-gray-500">{sub}</div>}
    </div>
  )
}

export default function DashboardPage() {
  const { companyId, companyName } = useAccounting()
  const asOf = today()
  const { data: d, isLoading, error } = useDashboard(companyId, asOf)

  const monthly = useMemo(() => (d?.monthly ?? []).map((m) => ({
    month: new Date(`${m.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
    Sales: Number(m.sales), Purchases: Number(m.purchases),
  })), [d])
  const aging = useMemo(() => (d?.payablesAging ?? []).map((b) => ({ bucket: b.bucket, amount: Number(b.amount) })), [d])

  if (isLoading) return <div className="text-sm text-gray-600">Loading dashboard…</div>
  if (error || !d) return <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error instanceof Error ? error.message : 'Could not load the dashboard.'}</div>

  const profit = Number(d.fyToDate.profit)
  const attention = [
    d.drafts.vouchers > 0 && { text: `${d.drafts.vouchers} draft journal ${d.drafts.vouchers === 1 ? 'entry' : 'entries'} not posted`, to: '/accounts/journal-register' },
    d.drafts.purchaseInvoices > 0 && { text: `${d.drafts.purchaseInvoices} draft purchase ${d.drafts.purchaseInvoices === 1 ? 'invoice' : 'invoices'} not posted`, to: '/accounts/purchase-invoice' },
    d.drafts.bankPayments > 0 && { text: `${d.drafts.bankPayments} draft bank ${d.drafts.bankPayments === 1 ? 'payment' : 'payments'} not posted`, to: '/accounts/bank-payments' },
    d.unclearedPayments.count > 0 && { text: `${d.unclearedPayments.count} posted ${d.unclearedPayments.count === 1 ? 'payment' : 'payments'} awaiting bank clearance (${money(Number(d.unclearedPayments.amount))})`, to: '/accounts/bank-payments' },
    d.overdueBills.count > 0 && { text: `${d.overdueBills.count} overdue ${d.overdueBills.count === 1 ? 'bill' : 'bills'} (${money(Number(d.overdueBills.amount))} outstanding)`, to: '/accounts/purchase-invoice' },
  ].filter(Boolean) as { text: string; to: string }[]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-serif font-bold text-gray-900">Accounts Dashboard</h1>
        <p className="mt-1 text-sm text-gray-600">{companyName} · as of {d.asOf}{d.financialYear ? ` · FY ${d.financialYear.name}` : ''}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi label="Cash & Bank" value={money(Number(d.balances.cashAndBank))} />
        <Kpi label="Receivables" value={money(Number(d.balances.receivables))} />
        <Kpi label="Payables" value={money(Number(d.balances.payables))} />
        <Kpi label="FY profit" value={money(profit)} sub={`Income ${money(Number(d.fyToDate.income))} · Expense ${money(Number(d.fyToDate.expense))}`} tone={profit < 0 ? 'bad' : profit > 0 ? 'ok' : undefined} />
        <Kpi label="GST payable" value={money(Number(d.balances.gstPayable))} sub="Output − Input" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={card}>
          <h3 className="text-sm font-bold text-gray-900">Sales vs purchases</h3>
          <p className="mb-3 mt-0.5 text-xs text-gray-500">Taxable value by month, last 12 months.</p>
          {monthly.some((m) => m.Sales || m.Purchases) ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={monthly}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" vertical={false} />
                <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} />
                <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={(v) => compact.format(v)} width={56} />
                <Tooltip formatter={(v) => money(Number(v))} contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Sales" fill={COLORS[0]} radius={[4, 4, 0, 0]} />
                <Bar dataKey="Purchases" fill={COLORS[1]} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <div className="rounded-lg border border-dashed border-gray-300 p-10 text-center text-sm text-gray-600">No sales or purchases in the last 12 months.</div>}
        </section>

        <section className={card}>
          <h3 className="text-sm font-bold text-gray-900">Payables aging</h3>
          <p className="mb-3 mt-0.5 text-xs text-gray-500">Outstanding purchase invoices by days overdue.</p>
          {aging.some((b) => b.amount > 0) ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={aging} layout="vertical" margin={{ left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" horizontal={false} />
                <XAxis type="number" tick={axis} axisLine={false} tickLine={false} tickFormatter={(v) => compact.format(v)} />
                <YAxis type="category" dataKey="bucket" tick={axis} axisLine={false} tickLine={false} width={80} />
                <Tooltip formatter={(v) => money(Number(v))} contentStyle={tooltipStyle} />
                <Bar dataKey="amount" name="Outstanding" radius={[0, 4, 4, 0]}>
                  {aging.map((b, i) => <Cell key={b.bucket} fill={COLORS[i % COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <div className="rounded-lg border border-dashed border-gray-300 p-10 text-center text-sm text-gray-600">No outstanding payables.</div>}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={card}>
          <h3 className="text-sm font-bold text-gray-900">Needs attention</h3>
          {attention.length ? (
            <ul className="mt-3 space-y-2 text-sm">
              {attention.map((a) => (
                <li key={a.text}><Link className="text-gray-800 hover:underline" to={a.to}>{a.text}</Link></li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-emerald-700">All caught up — nothing needs attention.</p>}
        </section>

        <section className={card}>
          <h3 className="text-sm font-bold text-gray-900">Recent vouchers</h3>
          {d.recentVouchers.length ? (
            <table className="mt-3 w-full text-left text-sm">
              <thead className="text-xs uppercase text-gray-500"><tr><th className="py-1">Number</th><th>Date</th><th>Narration</th><th className="text-right">Amount</th></tr></thead>
              <tbody className="divide-y divide-gray-100">
                {d.recentVouchers.map((v) => (
                  <tr key={v.id}>
                    <td className="py-1.5">{v.voucherNumber}</td>
                    <td>{v.voucherDate}</td>
                    <td className="max-w-[16rem] truncate">{v.narration}</td>
                    <td className="text-right tabular-nums">{money(v.lines.reduce((s, l) => s + Number(l.debit), 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="mt-3 text-sm text-gray-600">No posted vouchers yet.</p>}
        </section>
      </div>
    </div>
  )
}
