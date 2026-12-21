import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { req } from '@/accounts/lib/queries/sales-invoices'

export type Receipt = {
  id: string; companyId: string; number: string; receiptDate: string; payer: string
  bankLedgerId: string; categoryLedgerId: string | null; linkedSalesInvoiceId: string | null
  mode: string; reference: string; amount: string; narration: string
  clearance: 'Pending' | 'Cleared'; status: 'draft' | 'posted' | 'cancelled'; postedVoucherId: string | null
}
export type ReceiptInput = {
  number: string; receiptDate: string; payer: string; bankLedgerId: string
  categoryLedgerId?: string; linkedSalesInvoiceId?: string; mode: string; reference: string
  amount: number; narration: string
}

const url = (companyId: string, rest = '') => `/companies/${encodeURIComponent(companyId)}/receipts${rest}`

export function useReceipts(companyId: string) {
  return useQuery({ queryKey: ['accounting', 'receipts', companyId], queryFn: () => req<Receipt[]>(url(companyId)), enabled: Boolean(companyId) })
}

// A receipt changes invoice paid/outstanding, the dashboard and the ledgers.
function useReceiptMutation<V>(fn: (v: V) => Promise<Receipt>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => { qc.invalidateQueries({ queryKey: ['accounting'] }); qc.invalidateQueries({ queryKey: ['sales-invoices'] }) } })
}

const json = (method: string, body?: unknown) => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })

export const useCreateReceipt = (companyId: string) => useReceiptMutation((input: ReceiptInput) => req<Receipt>(url(companyId), json('POST', input)))
export const useUpdateReceipt = (companyId: string) => useReceiptMutation(({ id, input }: { id: string; input: ReceiptInput }) => req<Receipt>(url(companyId, `/${id}`), json('PUT', input)))
export const usePostReceipt = (companyId: string) => useReceiptMutation((id: string) => req<Receipt>(url(companyId, `/${id}/post`), json('POST')))
export const useCancelReceipt = (companyId: string) => useReceiptMutation(({ id, reason }: { id: string; reason?: string }) => req<Receipt>(url(companyId, `/${id}/cancel`), json('POST', { reason })))
export const useSetReceiptClearance = (companyId: string) => useReceiptMutation(({ id, clearance }: { id: string; clearance: 'Pending' | 'Cleared' }) => req<Receipt>(url(companyId, `/${id}/clearance`), json('PATCH', { clearance })))
