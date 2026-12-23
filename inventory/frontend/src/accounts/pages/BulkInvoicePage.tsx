'use client'

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileCheck2, FolderInput, Printer } from 'lucide-react'
import type { Buyer, ComputedInvoice, Entity, InvoiceDraft } from '@accounts-shared'
import { fetchEntities } from '@/accounts/lib/api'
import { useBuyers, useSaveBuyer } from '@/accounts/lib/queries/buyers'
import { useIssueSalesInvoice } from '@/accounts/lib/queries/sales-invoices'
import { buildDraft, plansFromFiles, type InvoicePlan } from '@/accounts/lib/draftsFromFiles'
import { fileKey, matchBuyer } from '@/accounts/lib/matchBuyer'
import { InvoicePreview } from '@/accounts/components/sale-invoice/preview/InvoicePreview'

type Issued = { ok: true; draft: InvoiceDraft; computed: ComputedInvoice }
type Result = Issued | { ok: false; message: string }

export default function BulkInvoicePage() {
  const [entities, setEntities] = useState<Entity[]>([])
  const { data: buyers = [], isSuccess: buyersLoaded } = useBuyers()
  const saveBuyer = useSaveBuyer()
  const issue = useIssueSalesInvoice()
  const [plans, setPlans] = useState<InvoicePlan[]>([])
  const [fileErrors, setFileErrors] = useState<{ fileName: string; message: string }[]>([])
  const [picked, setPicked] = useState<Record<string, string>>({}) // plan id -> buyer id chosen by hand
  const [remember, setRemember] = useState<Record<string, boolean>>({})
  const [start, setStart] = useState<Record<string, string>>({}) // seller id -> first invoice number
  const [results, setResults] = useState<Record<string, Result>>({})
  const [busy, setBusy] = useState(false)
  const [printing, setPrinting] = useState<Issued | null>(null)

  useEffect(() => { fetchEntities().then(setEntities).catch(() => setFileErrors([{ fileName: '', message: 'Could not load seller presets. Is the accounts service running?' }])) }, [])
  useEffect(() => { if (printing) { window.print(); setPrinting(null) } }, [printing])

  const buyerFor = (p: InvoicePlan): Buyer | undefined => {
    const m = matchBuyer(p.fileName, buyers)
    return buyers.find((b) => b.id === picked[p.id]) ?? (m.status === 'matched' ? m.buyer : undefined)
  }

  // prefix + running number per seller, in file order (stable, so a retry reuses the same numbers)
  const numbers = useMemo(() => {
    const next: Record<string, number> = {}
    return Object.fromEntries(plans.map((p) => {
      const first = parseInt(start[p.seller.id] ?? '', 10)
      const n = (next[p.seller.id] = (next[p.seller.id] ?? 0) + 1) - 1
      return [p.id, Number.isFinite(first) ? `${p.seller.invoicePrefix ?? ''}${first + n}` : '']
    }))
  }, [plans, start])

  const sellers = [...new Map(plans.map((p) => [p.seller.id, p.seller])).values()]
  const todo = plans.filter((p) => !results[p.id]?.ok)
  const ready = todo.length > 0 && todo.every((p) => buyerFor(p) && numbers[p.id])

  const onFolder = async (files: File[]) => {
    const xlsx = files.filter((f) => /\.xlsx$/i.test(f.name) && !f.name.startsWith('~$')).sort((a, b) => a.name.localeCompare(b.name))
    const { plans, errors } = await plansFromFiles(xlsx, entities)
    setPlans(plans); setFileErrors(errors); setPicked({}); setRemember({}); setResults({})
  }

  const issueAll = async () => {
    setBusy(true)
    const latest = new Map<string, Buyer>()
    for (const p of todo) {
      const buyer = buyerFor(p)!
      const draft = buildDraft(p, buyer, numbers[p.id])
      try {
        const inv = await issue.mutateAsync(draft)
        setResults((r) => ({ ...r, [p.id]: { ok: true, draft, computed: inv.computed as ComputedInvoice } }))
        const key = fileKey(p.fileName)
        const cur = latest.get(buyer.id) ?? buyer
        if (remember[p.id] && key && !cur.matchKeys.includes(key)) {
          latest.set(buyer.id, await saveBuyer.mutateAsync({ ...cur, matchKeys: [...cur.matchKeys, key] }).catch(() => cur))
        }
      } catch (e) {
        setResults((r) => ({ ...r, [p.id]: { ok: false, message: e instanceof Error ? e.message : 'Could not issue' } }))
      }
    }
    setBusy(false)
  }

  return (
    <div className="space-y-6">
      <div data-no-print className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-serif font-bold text-gray-900 mb-1">Bulk Invoices</h1>
          <p className="text-gray-600 text-sm">Pick a folder of rental ledgers: each .xlsx becomes one invoice. Files are read in your browser; only the invoices are sent.</p>
        </div>
        <div className="flex gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 px-3.5 h-10 rounded-xl border border-gray-300 bg-white text-gray-700 text-sm font-medium hover:bg-gray-50">
            <FolderInput className="w-4 h-4" /> Choose folder
            <input type="file" multiple className="hidden" {...({ webkitdirectory: '' } as object)}
              onChange={(e) => { void onFolder(Array.from(e.target.files ?? [])); e.target.value = '' }} />
          </label>
          <button type="button" disabled={!ready || busy} onClick={issueAll}
            className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-xl bg-gray-900 text-white text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-800">
            <FileCheck2 className="w-4 h-4" /> {busy ? 'Issuing…' : `Issue ${todo.length || ''} invoices`}
          </button>
        </div>
      </div>

      {fileErrors.map((e) => (
        <div key={e.fileName + e.message} data-no-print className="rounded-lg border border-red-200 bg-red-50 text-red-700 px-3 py-2 text-sm">{e.fileName && <b>{e.fileName}: </b>}{e.message}</div>
      ))}

      {buyersLoaded && !buyers.length && (
        <div data-no-print className="rounded-lg border border-amber-300 bg-amber-50 text-amber-800 px-3 py-2 text-sm">
          No buyers saved yet, so the Buyer dropdowns are empty. <Link to="/accounts/buyers" className="font-semibold underline">Add buyers first</Link>, then come back and choose the folder again.
        </div>
      )}

      {!!plans.length && (
        <div data-no-print className="rounded-2xl border border-[#E7E2D8] bg-white p-5 space-y-4">
          <div className="flex flex-wrap gap-4">
            {sellers.map((s) => (
              <label key={s.id} className="text-xs font-semibold text-gray-500">{s.name ?? s.id} — first invoice number
                <div className="mt-1 flex items-center gap-1"><span className="text-sm text-gray-700">{s.invoicePrefix}</span>
                  <input className="form-input w-24" inputMode="numeric" value={start[s.id] ?? ''} onChange={(e) => setStart({ ...start, [s.id]: e.target.value })} placeholder="101" />
                </div>
              </label>
            ))}
          </div>
          <div className="overflow-auto">
            <table className="acc-table min-w-full text-left text-sm">
              <thead className="bg-[#F6F3ED] font-semibold uppercase text-gray-500">
                <tr><th>File</th><th>Seller</th><th>Buyer</th><th>Invoice no.</th><th>Items</th><th>Result</th></tr>
              </thead>
              <tbody className="divide-y divide-[#F0EDE6]">
                {plans.map((p) => {
                  const m = matchBuyer(p.fileName, buyers)
                  const buyer = buyerFor(p)
                  const r = results[p.id]
                  return (
                    <tr key={p.id}>
                      <td>{p.fileName}</td>
                      <td>{p.seller.name ?? p.seller.id}</td>
                      <td>
                        <select className="form-input" disabled={r?.ok} value={buyer?.id ?? ''} onChange={(e) => setPicked({ ...picked, [p.id]: e.target.value })}>
                          <option value="">{m.status === 'ambiguous' ? 'Ambiguous: pick one' : 'No buyer: pick one'}</option>
                          {buyers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                        {picked[p.id] && !r?.ok && (
                          <label className="mt-1 flex items-center gap-1 text-xs text-gray-600">
                            <input type="checkbox" checked={!!remember[p.id]} onChange={(e) => setRemember({ ...remember, [p.id]: e.target.checked })} /> Remember “{fileKey(p.fileName)}”
                          </label>
                        )}
                      </td>
                      <td>{numbers[p.id] || '—'}</td>
                      <td>{p.lines.length}</td>
                      <td>
                        {r?.ok && <><span className="text-emerald-700">✓ Issued</span> <button className="ml-2 inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2 py-0.5 text-xs" onClick={() => setPrinting(r)}><Printer className="w-3 h-3" /> Print</button></>}
                        {r && !r.ok && <span className="text-red-700">✗ {r.message}</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {printing && <div className="hidden print:block"><InvoicePreview invoice={printing.computed} draft={printing.draft} /></div>}
    </div>
  )
}
