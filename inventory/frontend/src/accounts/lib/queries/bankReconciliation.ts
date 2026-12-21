import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { req } from '@/accounts/lib/queries/sales-invoices'
import type { BookItem } from '@/accounts/lib/bankMatcher'

const base = (companyId: string) => `/companies/${encodeURIComponent(companyId)}/bank-reconciliation`

/** Posted payments + receipts of a bank ledger, from the start of time to `to`. */
export function useBookItems(companyId: string, bankLedgerId: string, to: string) {
  return useQuery({
    queryKey: ['accounting', 'bank-reconciliation', companyId, bankLedgerId, to],
    queryFn: () => req<BookItem[]>(`${base(companyId)}/book-items?bankLedgerId=${encodeURIComponent(bankLedgerId)}&from=1900-01-01&to=${to}`),
    enabled: Boolean(companyId && bankLedgerId && to),
  })
}

export function useClearBookItems(companyId: string, bankLedgerId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { items: { type: BookItem['type']; id: string }[]; clearance: 'Cleared' | 'Pending' }) =>
      req<{ updated: number }>(`${base(companyId)}/clear`, { method: 'POST', body: JSON.stringify({ ...v, bankLedgerId }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounting'] }),
  })
}
