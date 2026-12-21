import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { req } from '@/accounts/lib/queries/sales-invoices'

export type CreditNote = {
  id: string; companyId: string; number: string; noteDate: string; salesInvoiceId: string; reason: string; gstRate: number
  taxableAmount: string; cgstAmount: string; sgstAmount: string; igstAmount: string; totalAmount: string
  status: 'draft' | 'posted' | 'cancelled'; postedVoucherId: string | null
}
export type CreditNoteInput = { number: string; noteDate: string; salesInvoiceId: string; reason: string; taxableAmount: number }

const url = (companyId: string, rest = '') => `/companies/${encodeURIComponent(companyId)}/credit-notes${rest}`

export function useCreditNotes(companyId: string) {
  return useQuery({ queryKey: ['accounting', 'credit-notes', companyId], queryFn: () => req<CreditNote[]>(url(companyId)), enabled: Boolean(companyId) })
}

// A credit note changes invoice credited/outstanding, the dashboard, GST and the ledgers.
function useCreditNoteMutation<V>(fn: (v: V) => Promise<CreditNote>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => { qc.invalidateQueries({ queryKey: ['accounting'] }); qc.invalidateQueries({ queryKey: ['sales-invoices'] }) } })
}

const json = (method: string, body?: unknown) => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })

export const useCreateCreditNote = (companyId: string) => useCreditNoteMutation((input: CreditNoteInput) => req<CreditNote>(url(companyId), json('POST', input)))
export const useUpdateCreditNote = (companyId: string) => useCreditNoteMutation(({ id, input }: { id: string; input: CreditNoteInput }) => req<CreditNote>(url(companyId, `/${id}`), json('PUT', input)))
export const usePostCreditNote = (companyId: string) => useCreditNoteMutation((id: string) => req<CreditNote>(url(companyId, `/${id}/post`), json('POST')))
export const useCancelCreditNote = (companyId: string) => useCreditNoteMutation(({ id, reason }: { id: string; reason?: string }) => req<CreditNote>(url(companyId, `/${id}/cancel`), json('POST', { reason })))
