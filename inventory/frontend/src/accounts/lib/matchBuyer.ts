import { normalizeMatchText, type Buyer } from '@accounts-shared'

export type BuyerMatch =
  | { status: 'matched'; buyer: Buyer }
  | { status: 'ambiguous'; candidates: Buyer[] }
  | { status: 'none' }

const MONTHS = /^(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC|JANUARY|FEBRUARY|MARCH|APRIL|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER)$/

/** Whole-word "contains": key "ACME" matches "ACME NOV 2026" but not "ACMEX". */
const hasWord = (text: string, key: string) => ` ${text} `.includes(` ${key} `)

/**
 * Picks the buyer whose name or match word is found in the file name; the longest hit wins.
 * Two different buyers tied on the longest hit is "ambiguous" (the operator chooses).
 */
export function matchBuyer(fileName: string, buyers: Buyer[]): BuyerMatch {
  const text = normalizeMatchText(fileName)
  const scored = buyers
    .map((buyer) => ({ buyer, score: Math.max(0, ...[buyer.name, ...buyer.matchKeys].map(normalizeMatchText).filter((k) => k && hasWord(text, k)).map((k) => k.length)) }))
    .filter((s) => s.score > 0)
  if (!scored.length) return { status: 'none' }
  const best = Math.max(...scored.map((s) => s.score))
  const top = scored.filter((s) => s.score === best).map((s) => s.buyer)
  return top.length === 1 ? { status: 'matched', buyer: top[0] } : { status: 'ambiguous', candidates: top }
}

/** The part of a file name worth remembering: numbers and month names are dropped so next month's file still matches. */
export const fileKey = (fileName: string) =>
  normalizeMatchText(fileName).split(' ').filter((w) => !/^\d+$/.test(w) && !MONTHS.test(w)).join(' ')
