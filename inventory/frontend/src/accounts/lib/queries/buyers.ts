import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Buyer, BuyerInput } from '@accounts-shared'
import { req } from './sales-invoices'

export const useBuyers = () => useQuery({ queryKey: ['buyers'], queryFn: () => req<Buyer[]>('/buyers') })

export function useSaveBuyer() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...buyer }: BuyerInput & { id?: string }) =>
      req<Buyer>(id ? `/buyers/${id}` : '/buyers', { method: id ? 'PUT' : 'POST', body: JSON.stringify(buyer) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['buyers'] }),
  })
}

export function useDeleteBuyer() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => req<void>(`/buyers/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['buyers'] }),
  })
}
