'use client'

import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { Buyer } from '@accounts-shared'
import { useBuyers, useDeleteBuyer, useSaveBuyer } from '@/accounts/lib/queries/buyers'
import { useConfirm } from '@/accounts/components/confirm'
import { errMessage, useToast } from '@/accounts/components/toaster'
import { exportCsv } from '@/accounts/lib/accounting'
import { filterRows } from '@/accounts/lib/list-utils'
import { ErrorBanner, Header, ListToolbar, NoResults, TableSkeleton, button, useListFilters } from '@/accounts/components/page-kit'

type Form = Omit<Buyer, 'id' | 'matchKeys'> & { id?: string; matchKeys: string }
const blank: Form = { name: '', address: '', gstin: '', stateName: '', stateCode: '', matchKeys: '' }

export default function BuyersPage() {
  const { data: buyers = [], isLoading, error: loadError, refetch } = useBuyers()
  const toast = useToast()
  const filters = useListFilters()
  const shown = useMemo(() => filterRows(buyers, filters.f, { search: (b) => `${b.name} ${b.gstin} ${b.matchKeys.join(' ')}` }), [buyers, filters.f])
  const save = useSaveBuyer()
  const del = useDeleteBuyer()
  const [form, setForm] = useState<Form | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirm, confirmDialog] = useConfirm()

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f!, ...patch }))
  const submit = () => {
    setError(null)
    const { matchKeys, ...rest } = form!
    save.mutate({ ...rest, matchKeys: matchKeys.split(',').map((k) => k.trim()).filter(Boolean) }, {
      onSuccess: () => { toast.success(`Buyer ${rest.name} ${rest.id ? 'updated' : 'added'}`); setForm(null) },
      onError: (e) => { const m = errMessage(e, 'Could not save the buyer'); setError(m); toast.error(m) },
    })
  }

  return (
    <div className="space-y-6">
      <Header
        title="Buyers"
        description="Saved bill-to details. Bulk Invoices picks a buyer when its name or a match word appears in the Excel file name."
        action={<button type="button" onClick={() => { setError(null); setForm(blank) }} className={button}><Plus className="w-4 h-4" /> Add buyer</button>}
      />

      {form && (
        <div className="rounded-2xl border border-[#E7E2D8] bg-white p-5 grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-gray-500">Name
            <input autoFocus className="form-input mt-1" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label className="text-xs font-semibold text-gray-500">GSTIN / UIN
            <input className="form-input mt-1 uppercase" value={form.gstin}
              onChange={(e) => { const gstin = e.target.value.toUpperCase(); set({ gstin, stateCode: /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : form.stateCode }) }} />
          </label>
          <label className="col-span-2 text-xs font-semibold text-gray-500">Address
            <textarea className="form-input mt-1" rows={2} value={form.address} onChange={(e) => set({ address: e.target.value })} />
          </label>
          <label className="text-xs font-semibold text-gray-500">State
            <input className="form-input mt-1" value={form.stateName} onChange={(e) => set({ stateName: e.target.value })} placeholder="Karnataka" />
          </label>
          <label className="text-xs font-semibold text-gray-500">State code (filled from the GSTIN)
            <input className="form-input mt-1" value={form.stateCode} onChange={(e) => set({ stateCode: e.target.value.trim() })} placeholder="29" />
          </label>
          <label className="col-span-2 text-xs font-semibold text-gray-500">Match words (comma separated; the buyer name always counts)
            <input className="form-input mt-1" value={form.matchKeys} onChange={(e) => set({ matchKeys: e.target.value })} placeholder="ACME, ACME TECH" />
          </label>
          {error && <p className="col-span-2 text-sm text-red-700">{error}</p>}
          <div className="col-span-2 flex gap-2">
            <button type="button" disabled={save.isPending} onClick={submit} className="px-3.5 h-10 rounded-xl bg-gray-900 text-white text-sm font-medium disabled:opacity-40">{save.isPending ? 'Saving…' : 'Save'}</button>
            <button type="button" onClick={() => setForm(null)} className="px-3.5 h-10 rounded-xl border border-gray-300 bg-white text-sm font-medium text-gray-700">Cancel</button>
          </div>
        </div>
      )}

      <ErrorBanner error={loadError} what="buyers" onRetry={() => refetch()} />
      {!!buyers.length && (
        <ListToolbar filters={filters} noDate count={shown.length} total={buyers.length} placeholder="Search name or GSTIN"
          onExport={() => exportCsv('buyers.csv', ['Name', 'GSTIN', 'State', 'State code', 'Address', 'Match words'], shown.map((b) => [b.name, b.gstin, b.stateName, b.stateCode, b.address, b.matchKeys.join(', ')]))} />
      )}
      {isLoading && <TableSkeleton cols={5} rows={4} />}
      {!isLoading && !!shown.length && (
        <div className="max-h-[calc(100vh-15rem)] overflow-auto rounded-2xl border border-[#E7E2D8] bg-white">
          <table className="acc-table min-w-full text-left text-sm">
            <thead className="bg-[#F6F3ED] font-semibold uppercase text-gray-500">
              <tr><th>Name</th><th>GSTIN</th><th>State</th><th>Match words</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE6]">
              {shown.map((b) => (
                <tr key={b.id}>
                  <td>{b.name}</td>
                  <td>{b.gstin || '—'}</td>
                  <td>{b.stateName} {b.stateCode && `(${b.stateCode})`}</td>
                  <td>{b.matchKeys.join(', ') || '—'}</td>
                  <td className="acts">
                    <button className="rounded-lg border border-gray-300 bg-white" onClick={() => { setError(null); setForm({ ...b, matchKeys: b.matchKeys.join(', ') }) }}>Edit</button>
                    <button aria-label={`Delete ${b.name}`} disabled={del.isPending} className="rounded-lg border border-red-200 bg-white text-red-700 disabled:opacity-50"
                      onClick={() => confirm({ title: 'Delete this buyer?', message: `${b.name} will be removed. Issued invoices are not affected.`, confirmLabel: 'Delete',
                        onConfirm: () => del.mutate(b.id, { onSuccess: () => toast.success(`Buyer ${b.name} deleted`), onError: (e) => toast.error(errMessage(e, 'Could not delete the buyer')) }) })}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!isLoading && !!buyers.length && !shown.length && <NoResults onClear={filters.clear} />}
      {!isLoading && !loadError && !buyers.length && <div className="rounded-2xl border border-dashed border-[#D9D4C9] bg-white/70 p-10 text-center text-sm text-gray-500">No buyers yet. Add one, or pick a buyer on the Bulk Invoices page and tick “Remember this file name”.</div>}
      {confirmDialog}
    </div>
  )
}
