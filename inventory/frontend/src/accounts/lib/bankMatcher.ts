import type { StatementLine } from '@/accounts/lib/statementParser'

export type BookItem = {
  type: 'bank_payment' | 'receipt'; id: string; number: string; date: string; party: string; reference: string
  amount: string; direction: 'in' | 'out'; clearance: 'Pending' | 'Cleared'
}
export type Match = { line: number; item: string; score: number }

export const itemKey = (i: Pick<BookItem, 'type' | 'id'>) => `${i.type}:${i.id}`
const paise = (n: number | string) => Math.round(Number(n) * 100)
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86400000
const alnum = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Amount must be equal (else null, no candidate). Then: reference 100, date within +-3 days 14..20 (closer is better), party-name tokens in the narration 5 each up to 15. */
export function scorePair(line: StatementLine, item: BookItem): number | null {
  const out = line.debit > 0
  if (item.direction !== (out ? 'out' : 'in') || paise(out ? line.debit : line.credit) !== paise(item.amount)) return null
  let score = 0
  const ref = alnum(item.reference)
  const text = alnum(`${line.reference} ${line.description}`)
  if (ref.length >= 3 && (alnum(line.reference) === ref || text.includes(ref))) score += 100
  const days = Math.abs(dayNumber(line.date) - dayNumber(item.date))
  if (days <= 3) score += 20 - days * 2
  const words = line.description.toLowerCase()
  const tokens = item.party.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 3)
  score += Math.min(15, tokens.filter((t) => words.includes(t)).length * 5)
  return score > 0 ? score : null
}

/**
 * One-to-one auto-match of statement lines to uncleared book items. A pair is accepted only when no other
 * candidate pair on the same line or the same item scores as high, so ties are left for the user.
 * ponytail: O(pairs^2) per round; fine for a month of statement lines, index by amount if files reach tens of thousands.
 */
export function matchStatement(lines: StatementLine[], items: BookItem[]): Match[] {
  const open = items.filter((i) => i.clearance === 'Pending')
  let pairs: Match[] = []
  lines.forEach((line, li) => open.forEach((item) => {
    const score = scorePair(line, item)
    if (score !== null) pairs.push({ line: li, item: itemKey(item), score })
  }))
  const matches: Match[] = []
  for (;;) {
    const dominant = pairs.filter((p) => !pairs.some((q) => q !== p && (q.line === p.line || q.item === p.item) && q.score >= p.score))
    if (!dominant.length) return matches
    matches.push(...dominant)
    const lineDone = new Set(dominant.map((p) => p.line)), itemDone = new Set(dominant.map((p) => p.item))
    pairs = pairs.filter((p) => !lineDone.has(p.line) && !itemDone.has(p.item))
  }
}
