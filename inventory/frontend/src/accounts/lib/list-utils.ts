// Pure helpers for register pages: client-side filtering, next document number, date maths.

export type FilterConfig<T> = {
  /** All text a free-text query is matched against. */
  search: (row: T) => string
  /** ISO date used for the from/to range. Omit to ignore from/to. */
  date?: (row: T) => string
  /** Named dropdown filters: the filter value must equal what the function returns (case-insensitive). */
  facets?: Record<string, (row: T) => string>
}

/**
 * filters = { q, from, to, <facet>: value }. Empty values are ignored. `q` is split on spaces and every word must appear.
 */
export function filterRows<T>(rows: T[], filters: Record<string, string | undefined>, cfg: FilterConfig<T>): T[] {
  const words = (filters.q ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const { from, to } = filters
  const facets = Object.entries(cfg.facets ?? {}).filter(([k]) => filters[k])
  return rows.filter((row) => {
    if (words.length) {
      const text = cfg.search(row).toLowerCase()
      if (!words.every((w) => text.includes(w))) return false
    }
    if (cfg.date && (from || to)) {
      const d = (cfg.date(row) ?? '').slice(0, 10)
      if ((from && d < from) || (to && d > to)) return false
    }
    return facets.every(([k, get]) => (get(row) ?? '').toLowerCase() === filters[k]!.toLowerCase())
  })
}

/**
 * Next "PREFIX-0001" style number: highest numeric suffix among `PREFIX-<digits>` entries + 1, padded to 4.
 * Counting the list length instead collides after cancellations/deletions.
 */
export function nextNumber(existing: string[], prefix: string): string {
  const head = `${prefix}-`
  let max = 0
  for (const n of existing) {
    if (!n.startsWith(head)) continue
    const rest = n.slice(head.length)
    if (/^\d+$/.test(rest)) max = Math.max(max, Number(rest))
  }
  return `${head}${String(max + 1).padStart(4, '0')}`
}

/** ISO date + n days (UTC arithmetic, so DST can't shift it). Returns '' for an invalid date. */
export function addDays(iso: string, n: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return ''
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10)
}
