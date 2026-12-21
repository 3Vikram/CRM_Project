'use client'

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FileCheck2, RotateCcw } from 'lucide-react'
import type { Entity, LineItem } from '@accounts-shared'
import { fetchEntities, computeInvoice, ComputationError } from '@/accounts/lib/api'
import { useDebounced } from '@/accounts/lib/useDebounced'
import { Toast } from '@/components/toast'
import { ExcelDropzone } from '@/accounts/components/sale-invoice/ExcelDropzone'
import { ControlsPanel } from '@/accounts/components/sale-invoice/ControlsPanel'
import { InvoicePreview } from '@/accounts/components/sale-invoice/preview/InvoicePreview'
import { groupIdentical } from '@/accounts/lib/groupLines'
import { pickSellerFromRows } from '@/accounts/lib/draftsFromFiles'
import { fmtDate } from '@/accounts/lib/accounting'
import { useConfirm } from '@/accounts/components/confirm'
import { useIssueSalesInvoice, useSalesInvoices, useCancelSalesInvoice } from '@/accounts/lib/queries/sales-invoices'
import {
  DraftProvider,
  useDraft,
  useClearDraft,
} from './sale-invoice/draft-context'

function SaleInvoiceInner() {
  const { draft, dispatch } = useDraft()
  const [entities, setEntities] = useState<Entity[]>([])
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [computed, setComputed] = useState<import('@accounts-shared').ComputedInvoice | null>(null)
  const [compErr, setCompErr] = useState<string | null>(null)
  const [computing, setComputing] = useState(false)
  const [, forceTick] = useState(0)

  // load seller presets once
  useEffect(() => {
    let cancelled = false
    fetchEntities()
      .then((e) => {
        if (cancelled) return
        setEntities(e)
        // ensure draft has a valid seller for compute from the start
        if (!e.find((x) => x.id === draft.sellerId)) {
          dispatch({ type: 'SET_SELLER', entity: e[0] })
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadErr(err instanceof Error ? err.message : 'failed')
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const debouncedDraft = useDebounced(draft, 350)

  // recompute on every meaningful edit (debounced)
  useEffect(() => {
    if (draft.lines.length === 0) {
      setComputed(null)
      return
    }
    let cancelled = false
    setComputing(true)
    setCompErr(null)
    computeInvoice(debouncedDraft)
      .then((c) => {
        if (cancelled) return
        setComputed(c)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (err instanceof ComputationError)
          setCompErr(`${err.message}` + (err.issues.length ? ' — see console' : ''))
        else setCompErr((err as Error).message)
      })
      .finally(() => {
        if (cancelled) return
        setComputing(false)
        forceTick((n) => n + 1)
      })
    return () => {
      cancelled = true
    }
  }, [debouncedDraft])

  const hasRows = draft.lines.length > 0

  const handleDrop = (rows: LineItem[]) => {
    const seller = pickSellerFromRows(rows, entities)
    // The invoice itself is configuration-based: one configuration line with
    // all of its device serial numbers beneath it.
    dispatch({ type: 'SET_LINES_AND_SELLER', lines: groupIdentical(rows), entity: seller })
  }

  const clearDraft = useClearDraft()
  const issueInvoice = useIssueSalesInvoice()
  const cancelInvoice = useCancelSalesInvoice()
  const { data: history } = useSalesInvoices(draft.sellerId)
  const [issueError, setIssueError] = useState<string | null>(null)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [confirm, confirmDialog] = useConfirm()

  const handleReset = () => {
    clearDraft()
    dispatch({ type: 'RESET', seller: entities[0] })
    setComputed(null)
    setCompErr(null)
  }

  const handleIssue = async () => {
    setIssueError(null)
    try {
      await issueInvoice.mutateAsync(draft)
      window.print()
      clearDraft()
      dispatch({ type: 'RESET', seller: entities[0] })
      setComputed(null)
    } catch (err) {
      setIssueError(err instanceof Error ? err.message : 'Could not issue the invoice')
    }
  }

  const mixedCompany = useMemo(() => {
    const companies = new Set(draft.lines.map((l) => l.company).filter(Boolean))
    return companies.size > 1
  }, [draft.lines])

  const splitByCompany = (company: string) => {
    const entityId = company === 'SYNOV' ? 'synov' : company === '3VIKRAM' ? '3vikram' : draft.sellerId
    const seller = entities.find((entity) => entity.id === entityId)
    const lines = draft.lines.filter((line) => (line.company ?? '').toUpperCase() === company)
    if (seller) dispatch({ type: 'SET_LINES_AND_SELLER', lines, entity: seller })
    else dispatch({ type: 'SET_LINES', lines })
  }

  return (
    <div className="space-y-6">
      {/* Action bar */}
      <div className="flex flex-wrap items-end justify-between gap-3" data-no-print>
        <div>
          <h1 className="text-4xl font-serif font-bold text-gray-900 mb-1">
            Sale Invoice
          </h1>
          <p className="text-gray-600 text-sm">
            Drop the rental ledger, review the rows, then generate a GST invoice
            matching the Flatworld / SYNOV layout.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden whitespace-nowrap sm:inline-flex items-center px-2.5 h-8 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs">
            Autosaves to your account
          </span>
          <button
            type="button"
            disabled={!computed || Boolean(computed?.mixedCompany) || issueInvoice.isPending}
            title={computed?.mixedCompany ? 'Split SYNOV and 3VIKRAM rows into separate invoices before issuing.' : undefined}
            onClick={handleIssue}
            className="inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 h-10 rounded-xl bg-gray-900 text-white text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-800"
          >
            <FileCheck2 className="w-4 h-4" />
            {issueInvoice.isPending ? 'Issuing…' : 'Issue & Print'}
          </button>
          <button
            type="button"
            disabled={!computed || Boolean(computed?.mixedCompany)}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 h-10 rounded-xl border border-gray-300 bg-white text-gray-700 text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50"
          >
            <Download className="w-4 h-4" />
            Print preview
          </button>
          <button
            type="button"
            onClick={() => hasRows ? confirm({ title: 'Reset this invoice?', message: 'The dropped rows and everything you entered will be cleared.', confirmLabel: 'Reset', onConfirm: handleReset }) : handleReset()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 h-10 rounded-xl border border-gray-300 bg-white text-gray-700 text-sm font-medium hover:bg-gray-50"
          >
            <RotateCcw className="w-4 h-4" />
            Reset
          </button>
        </div>
      </div>

      {issueError && (
        <div data-no-print className="rounded-lg border border-red-200 bg-red-50 text-red-700 px-3 py-2 text-sm">
          Could not issue the invoice: {issueError}
        </div>
      )}
      {confirmDialog}
      {cancelError && <Toast message={cancelError} type="error" onClose={() => setCancelError(null)} />}
      {loadErr && (
        <div data-no-print className="rounded-lg border border-red-200 bg-red-50 text-red-700 px-3 py-2 text-sm">
          Could not load seller presets: {loadErr}. Check that the accounts service is running and try again.
        </div>
      )}
      {mixedCompany && (
        <div data-no-print className="rounded-lg border border-amber-300 bg-amber-50 text-amber-800 px-3 py-2 text-sm">
          <div className="font-semibold">
            The dropped rows contain mixed <code>COMPANY</code> values — split
            into two invoices before generating.
          </div>
          {computed?.mixedCompany && computed?.companyBreakdown && (
            <div className="mt-1 text-xs">
              {computed.companyBreakdown.map((c) => `${c.company}: ${c.count}`).join(' · ')}
            </div>
          )}
          <div className="mt-2 flex gap-2">
            {['SYNOV', '3VIKRAM'].filter((company) => draft.lines.some((line) => line.company === company)).map((company) => (
              <button key={company} type="button" onClick={() => splitByCompany(company)} className="rounded border border-amber-400 bg-white px-2 py-1 text-xs font-medium hover:bg-amber-100">
                Create {company} invoice
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Split-pane: controls | preview */}
      {!hasRows ? (
        <ExcelDropzonePreview onDrop={handleDrop} />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,540px)_minmax(0,1fr)] gap-6 items-start">
          <div className="controls-panel">
            <ControlsPanel entities={entities} />
          </div>
          <div className="preview-pane xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-auto">
            <InvoicePreview
              invoice={computed}
              draft={draft}
              loading={computing}
              error={compErr}
            />
          </div>
        </div>
      )}

      {!!history?.length && (
        <div data-no-print className="rounded-2xl border border-[#E7E2D8] bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-serif text-lg font-bold text-gray-900">Issued invoices for this seller</h2>
            <Link to="/accounts/sale-invoices" className="text-sm font-semibold text-gray-700 hover:underline">View all invoices →</Link>
          </div>
          <div className="overflow-auto">
            <table className="acc-table min-w-full text-left text-sm">
              <thead className="bg-[#F6F3ED] font-semibold uppercase text-gray-500">
                <tr><th>Invoice</th><th>Date</th><th>Buyer</th><th className="text-right">Total</th><th className="text-right">Outstanding</th><th>Status</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-[#F0EDE6]">
                {history.map((inv) => (
                  <tr key={inv.id}>
                    <td>{inv.invoiceNumber}</td>
                    <td className="nowrap">{fmtDate(inv.invoiceDate)}</td>
                    <td>{inv.buyerName}</td>
                    <td className="num">₹{Number(inv.grandTotal).toLocaleString('en-IN')}</td>
                    <td className="num">₹{Number(inv.outstanding).toLocaleString('en-IN')}</td>
                    <td>
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${inv.status === 'issued' ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-red-50 text-red-700 ring-red-200'}`}>{inv.status}</span>
                    </td>
                    <td className="acts">
                      {inv.status === 'issued' && (
                        <button
                          className="rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50"
                          onClick={() =>
                            confirm({
                              title: 'Cancel this invoice?',
                              message: `${inv.invoiceNumber} will be marked cancelled and its ledger entries reversed.`,
                              confirmLabel: 'Cancel invoice',
                              onConfirm: () => cancelInvoice.mutate(
                                { id: inv.id, companyId: inv.companyId, reason: 'Cancelled from Sale Invoice history' },
                                { onError: (err) => setCancelError(err instanceof Error ? err.message : 'Could not cancel invoice') },
                              ),
                            })
                          }
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

function ExcelDropzonePreview({ onDrop }: { onDrop: (r: LineItem[]) => void }) {
  return <ExcelDropzone onRows={(rows) => onDrop(rows)} />
}

export default function SaleInvoicePage() {
  return (
    <DraftProvider>
      <SaleInvoiceInner />
    </DraftProvider>
  )
}
