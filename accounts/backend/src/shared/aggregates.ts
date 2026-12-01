// Pure report helpers shared by the Reports page, the Dashboard page and the dashboard endpoint.

/** Sums `amount` per `YYYY-MM` (string-sliced — no Date() timezone shifts). */
export function groupByMonth(dates: { date: string; amount: number }[]) {
  const byMonth = new Map<string, number>()
  for (const { date, amount } of dates) {
    const key = date.slice(0, 7)
    byMonth.set(key, (byMonth.get(key) ?? 0) + amount)
  }
  return byMonth
}

/** The 12 `YYYY-MM` keys ending at the month of `asOf`, oldest first. */
export function lastTwelveMonths(asOf: string): string[] {
  const end = new Date(`${asOf}T00:00:00`)
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(end.getFullYear(), end.getMonth() - (11 - i), 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
}

export const AGING_BUCKETS = ['Not due', '0-30 days', '31-60 days', '61-90 days', '90+ days'] as const

export function agingBuckets(bills: { outstanding: number; dueDate: string | null; invoiceDate: string }[], asOf: string) {
  const buckets = new Map<string, number>(AGING_BUCKETS.map((b) => [b, 0]))
  const asOfMs = Date.parse(asOf)
  for (const p of bills) {
    if (p.outstanding <= 0) continue
    const dueMs = Date.parse(p.dueDate ?? p.invoiceDate)
    const daysOverdue = Math.floor((asOfMs - dueMs) / 86_400_000)
    const bucket =
      daysOverdue <= 0 ? 'Not due'
        : daysOverdue <= 30 ? '0-30 days'
        : daysOverdue <= 60 ? '31-60 days'
        : daysOverdue <= 90 ? '61-90 days'
        : '90+ days'
    buckets.set(bucket, (buckets.get(bucket) ?? 0) + p.outstanding)
  }
  return AGING_BUCKETS.map((bucket) => ({ bucket, amount: buckets.get(bucket) ?? 0 }))
}
