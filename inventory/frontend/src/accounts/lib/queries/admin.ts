import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/accounts/lib/api'

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`)
  return body as T
}
const base = (companyId: string) => `/companies/${encodeURIComponent(companyId)}`
const send = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) })

// --- chart of accounts ----------------------------------------------------

export type AdminLedger = {
  id: string; code: string; name: string; nature: string; currentClassification: string; active: boolean
  openingBalanceEligible: boolean; billWise: boolean; scheduleIIIMap: string | null; system: boolean
}
export type LedgerInput = Partial<Pick<AdminLedger, 'code' | 'name' | 'nature' | 'currentClassification' | 'billWise' | 'openingBalanceEligible' | 'active'>> & { scheduleIIIMap?: string }

export const useAdminLedgers = (companyId: string) =>
  useQuery({ queryKey: ['accounting', 'admin-ledgers', companyId], queryFn: () => req<AdminLedger[]>(`${base(companyId)}/ledgers`), enabled: Boolean(companyId) })

export function useSaveLedger(companyId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: LedgerInput }) =>
      req<AdminLedger>(`${base(companyId)}/ledgers${id ? `/${id}` : ''}`, send(id ? 'PUT' : 'POST', input)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounting'] }),
  })
}

// --- books & periods ------------------------------------------------------

export type PeriodLock = { id: string; lockedThrough: string; reason: string; lockedBy: string; lockedAt: string; reopenedAt: string | null; reopenedBy: string | null; reopenReason: string | null }
export type FinancialYear = { id: string; name: string; startsOn: string; endsOn: string; closedAt: string | null }
export type Periods = { requireMakerChecker: boolean; financialYears: FinancialYear[]; currentLock: PeriodLock | null; locks: PeriodLock[] }

export const usePeriods = (companyId: string) =>
  useQuery({ queryKey: ['accounting', 'periods', companyId], queryFn: () => req<Periods>(`${base(companyId)}/periods`), enabled: Boolean(companyId) })

/** One mutation for every period action: path is relative to the company (e.g. `/periods/lock`). */
export function usePeriodAction(companyId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body?: object }) => req<unknown>(`${base(companyId)}${path}`, send('POST', body ?? {})),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounting'] }),
  })
}

// --- activity log ---------------------------------------------------------

export type ActivityFilters = { page: number; entityType: string; action: string; entityId: string; from: string; to: string; actor: string }
export type ActivityItem = { id: string; at: string; actorId: string; actorName: string | null; actorEmail: string | null; action: string; actionLabel: string; entityType: string; entityId: string; summary: string }
export type ActivityPage = { page: number; pageSize: number; total: number; entityTypes: string[]; items: ActivityItem[] }

export function useActivity(companyId: string, filters: ActivityFilters) {
  const qs = new URLSearchParams(Object.entries(filters).filter(([k, v]) => k !== 'page' && v !== '').map(([k, v]) => [k, String(v)]))
  if (filters.page > 1) qs.set('page', String(filters.page))
  return useQuery({ queryKey: ['accounting', 'activity', companyId, qs.toString()], queryFn: () => req<ActivityPage>(`${base(companyId)}/activity?${qs}`), enabled: Boolean(companyId), placeholderData: (prev) => prev })
}

// --- GST summary ----------------------------------------------------------

export type GstRow = { month: string; outwardTaxable: number; outputCgst: number; outputSgst: number; outputIgst: number; outputTax: number; inwardTaxable: number; inputCgst: number; inputSgst: number; inputIgst: number; inputTax: number; netPayable: number }
export type GstSummary = { from: string; to: string; rows: GstRow[]; totals: GstRow }

export const useGstSummary = (companyId: string, from: string, to: string) =>
  useQuery({ queryKey: ['accounting', 'gst-summary', companyId, from, to], queryFn: () => req<GstSummary>(`${base(companyId)}/reports/gst-summary?from=${from}&to=${to}`), enabled: Boolean(companyId && from && to && from <= to) })
