"use client"

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Download,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { Toast } from '@/sales/components/toast'
import { deleteLead, fetchLeads, type LeadRecord } from '@/sales/lib/leadApi'
import { PermissionGate } from '@/sales/components/PermissionGate'
import { ActionMenu } from '@/sales/components/ActionMenu'
import { PageFilters, PageFiltersToggle, type PageFilterField, type PageFilterValues } from '@/sales/components/PageFilters'
import { downloadExcelReport } from '@/lib/downloadExcelReport'
import { toExcelDate } from '@/sales/lib/excelFormat'
import { groupQuotationProducts } from '@/sales/lib/quotationProductGroups'

const entriesOptions = [10, 25, 50, 100]

const formatDate = (value?: string | null) => {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleDateString('en-GB')
}

const getDateFilterValue = (value?: string | null) => {
  if (!value) return ''
  const datePrefix = value.match(/^\d{4}-\d{2}-\d{2}/)?.[0]
  if (datePrefix) return datePrefix
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

const getProductNames = (products?: any[]) => {
  if (!products || !Array.isArray(products) || products.length === 0) return '-'
  return products
    .map((p) => p.productName || '')
    .filter(Boolean)
    .join(', ')
}

const calculateGrandTotal = (products?: any[]) => {
  if (!products || !Array.isArray(products) || products.length === 0) return '-'
  const firstProductGroup = groupQuotationProducts(products)[0] || []
  const total = firstProductGroup.reduce((sum, p) => {
    const quantity = Number(p.quantity) || 0
    const unitPrice = Number(p.unitPrice) || 0
    return sum + quantity * unitPrice
  }, 0)
  return total === 0 ? '-' : new Intl.NumberFormat('en-IN', { style: 'decimal', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(total)
}

const getUniqueValues = (items: Array<string | undefined>) =>
  Array.from(new Set(items.filter(Boolean) as string[])).sort()

const getCreatorDisplayName = (quote: Pick<LeadRecord, 'createdBy'>) => {
  const creatorName = quote.createdBy?.trim()
  return creatorName && creatorName.toLowerCase() !== 'system' ? creatorName : '—'
}

const fetchAllQuotations = async (quotationType: 'rent' | 'sold' | 'all') => {
  const firstPage = await fetchLeads({ status: 'Proposal Sent', ...(quotationType === 'all' ? {} : { quotationType }), page: 1, limit: 1000 })
  const records = [...firstPage.data]
  const totalPages = firstPage.pagination.totalPages || 1
  for (let page = 2; page <= totalPages; page += 1) {
    const response = await fetchLeads({ status: 'Proposal Sent', ...(quotationType === 'all' ? {} : { quotationType }), page, limit: 1000 })
    records.push(...response.data)
  }
  return records
}

interface QuotationDashboardPageProps {
  quotationTypeOverride?: 'rent' | 'sold' | 'all'
  embedded?: boolean
  tabs?: ReactNode
}

export default function QuotationDashboardPage({
  quotationTypeOverride,
  embedded = false,
  tabs,
}: QuotationDashboardPageProps = {}) {
  const navigate = useNavigate()
  const { type } = useParams<{ type?: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedRecordId = searchParams.get('recordId')
  const searchParam = searchParams.get('search') || ''
  const queryType = searchParams.get('type')
  const requestedType = type || queryType
  const quotationType: 'rent' | 'sold' | 'all' = quotationTypeOverride || (requestedType === 'sold' || requestedType === 'rent' ? requestedType : requestedType === 'all' ? 'all' : 'rent')
  const [quotations, setQuotations] = useState<LeadRecord[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [quotationPendingDeletion, setQuotationPendingDeletion] = useState<string | null>(null)
  const [isDeletingQuotation, setIsDeletingQuotation] = useState(false)
  const [filters, setFilters] = useState<PageFilterValues>({})
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false)
  const [entriesPerPage, setEntriesPerPage] = useState(10)
  const [page, setPage] = useState(1)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    setSearchQuery(searchParam)
    setPage(1)
  }, [searchParam])

  useEffect(() => {
    const loadQuotations = async () => {
      setIsLoading(true)
      setError(null)
      try {
        setQuotations(await fetchAllQuotations(quotationType))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load quotations')
      } finally {
        setIsLoading(false)
      }
    }

    void loadQuotations()
  }, [quotationType])

  const filterOptions = useMemo(() => {
    const createdByOptions = getUniqueValues(quotations.map(getCreatorDisplayName))
    const customerNameOptions = getUniqueValues(quotations.map((quote) => quote.companyName))
    return {
      createdByOptions,
      customerNameOptions,
    }
  }, [quotations])

  const filterFields = useMemo<PageFilterField[]>(() => [
    { key: 'createdBy', label: 'Created By', type: 'select', options: filterOptions.createdByOptions },
    { key: 'createdDate', label: 'Created Date', type: 'date' },
    { key: 'expectedClosure', label: 'Expected Closure', type: 'date' },
    { key: 'customerName', label: 'Customer Name', type: 'select', options: filterOptions.customerNameOptions },
  ], [filterOptions.createdByOptions, filterOptions.customerNameOptions])

  const filteredQuotations = useMemo(() => {
    return quotations.filter((quote) => {
      if (selectedRecordId) {
        return quote._id === selectedRecordId || quote.quotationId === selectedRecordId || quote.leadId === selectedRecordId
      }
      if (filters.createdBy && getCreatorDisplayName(quote) !== filters.createdBy) return false
      if (filters.createdDate && getDateFilterValue(quote.createdDate) !== filters.createdDate) return false
      if (filters.expectedClosure) {
        const quoteDateClosure = quote.quotationDetails?.expectedClosure
        if (getDateFilterValue(quoteDateClosure) !== filters.expectedClosure) return false
      }
      if (filters.customerName && (quote.companyName || '') !== filters.customerName) return false

      if (!searchQuery.trim()) return true
      const search = searchQuery.trim().toLowerCase()
      return [
        quote.quotationId || quote.leadId,
        quote.customerId,
        quote.createdBy,
        quote.companyName,
        quote.contactPerson,
        quote.email,
        quote.mobile,
        quote.assignedTo,
        quote.leadStatus,
        quote.quotationDetails?.stage,
        quote.quotationDetails?.expectedClosure,
        ...(quote.products || []).flatMap((product) => [product.productName, product.productDescription]),
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(search))
    })
  }, [quotations, selectedRecordId, filters, searchQuery])

  const pageCount = Math.max(1, Math.ceil(filteredQuotations.length / entriesPerPage))
  const pageData = filteredQuotations.slice((page - 1) * entriesPerPage, page * entriesPerPage)

  useEffect(() => {
    if (page > pageCount) setPage(pageCount)
  }, [pageCount, page])

  const handleDelete = (id: string) => {
    setQuotationPendingDeletion(id)
  }

  const confirmDelete = async () => {
    if (!quotationPendingDeletion || isDeletingQuotation) return
    const id = quotationPendingDeletion
    setIsDeletingQuotation(true)
    try {
      await deleteLead(id)
      setQuotations((prev) => prev.filter((quote) => quote._id !== id))
      setToast('Quotation deleted')
      setQuotationPendingDeletion(null)
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to delete quotation')
    } finally {
      setIsDeletingQuotation(false)
    }
  }

  const handleOpenQuotationPdf = (id: string) => {
    const pdfRoute = new URL(`/sales/quotations/view/${encodeURIComponent(id)}?openPdf=1`, window.location.origin)
    window.open(pdfRoute.toString(), '_blank')
  }

  const downloadReport = async () => {
    const headers = ['SL No.', 'Quotation ID', 'Created By', 'Customer Name', 'Contact Person', 'Products', 'Grand Total', 'Created Date', 'Expected Closure', 'Delivery']
    const rows = filteredQuotations.map((quote, index) => [
      index + 1,
      String(quote.quotationId || quote.leadId || ''),
      getCreatorDisplayName(quote),
      quote.companyName || '',
      quote.contactPerson || '',
      quote.products?.map((product) => product.productName || '').filter(Boolean).join(', ') || '',
      Number((groupQuotationProducts(quote.products || [])[0] || []).reduce(
        (total, product) => total + (Number(product.quantity) || 0) * (Number(product.unitPrice) || 0),
        0,
      )) || 0,
      toExcelDate(quote.createdDate),
      toExcelDate(quote.quotationDetails?.expectedClosure),
      quote.quotationDetails?.delivery || '',
    ])

    try {
      await downloadExcelReport({
        fileName: 'quotations-report.xlsx',
        sheetName: 'Quotations',
        headers,
        rows,
        textColumns: [1, 7, 8],
        centerColumns: [0, 1, 7, 8],
        leftColumns: [2, 3, 4, 5, 9],
        rightColumns: [6],
        currencyColumns: [6],
        wrapColumns: [3, 4, 5, 9],
        wideColumns: [3, 5, 9],
        columnWidths: [8, 18, 24, 32, 24, 40, 18, 14, 14, 24],
      })
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to download quotation report')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          {embedded ? (
            <h1 className="crm-page-heading">Quotation</h1>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigate('/sales/quotations')}
                className="mb-2 flex items-center gap-1 text-sm text-[#111827] hover:underline cursor-pointer"
              >
                ← Back to Quotation
              </button>
              <h1 className="crm-page-heading">{quotationType === 'all' ? 'Quotation List' : quotationType === 'sold' ? 'Sold Quotation Dashboard' : 'Rent Quotation Dashboard'}</h1>
            </>
          )}
        </div>
        <div className="flex w-full flex-wrap items-center justify-end gap-2 xl:w-auto">
          {selectedRecordId ? (
            <button type="button" onClick={() => { const next = new URLSearchParams(searchParams); next.delete('recordId'); setSearchParams(next) }} className="rounded-lg border border-[#EFECE5] bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-[#F2EFE8]">
              Show all quotations
            </button>
          ) : null}
          {embedded ? (
            <>
              <div className="relative w-full sm:w-44 lg:w-56">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => { setSearchQuery(event.target.value); setPage(1) }}
                  placeholder="Search"
                  className="w-full rounded-lg border border-[#EFECE5] bg-white py-2 pl-9 pr-3 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                />
              </div>
              <div className="flex h-10 items-center gap-2 whitespace-nowrap text-sm text-gray-700">
                <span>Show</span>
                <select
                  value={entriesPerPage}
                  onChange={(event) => { setEntriesPerPage(Number(event.target.value)); setPage(1) }}
                  className="rounded-lg border border-[#EFECE5] bg-white px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                >
                  {entriesOptions.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
                <span>entries</span>
              </div>
              <PageFiltersToggle isOpen={isFilterPanelOpen} onClick={() => setIsFilterPanelOpen((open) => !open)} />
              <button
                type="button"
                onClick={downloadReport}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-[#EFECE5] bg-[#F2EFE8] px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-[#E7E3DA]"
              >
                <Download className="h-4 w-4" /> Download Report
              </button>
            </>
          ) : null}
          {!embedded ? (
            <PermissionGate moduleName="quotations" action="create">
              <button onClick={() => navigate(quotationType === 'all' ? '/sales/quotations' : `/sales/quotations/new/${quotationType}`)} className="inline-flex items-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1E293B]"><Plus className="h-4 w-4" /> ADD NEW</button>
            </PermissionGate>
          ) : (
            <PermissionGate moduleName="quotations" action="create">
              <button onClick={() => navigate(`/sales/quotations/new/${quotationType}`)} className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-[#111827] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1E293B]"><Plus className="h-4 w-4" /> ADD NEW</button>
            </PermissionGate>
          )}
        </div>
      </div>

      {!embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#EFECE5] bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => { setSearchQuery(event.target.value); setPage(1) }}
                placeholder="Search"
                className="w-72 rounded-lg border border-[#EFECE5] bg-white py-2 pl-9 pr-3 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </div>
            <div className="flex items-center gap-2 text-sm text-gray-700">
              <span>Show</span>
              <select
                value={entriesPerPage}
                onChange={(event) => { setEntriesPerPage(Number(event.target.value)); setPage(1) }}
                className="rounded-lg border border-[#EFECE5] bg-white px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              >
                {entriesOptions.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
              <span>entries</span>
            </div>
            <PageFiltersToggle isOpen={isFilterPanelOpen} onClick={() => setIsFilterPanelOpen((open) => !open)} />
            <button
              type="button"
              onClick={downloadReport}
              className="inline-flex items-center gap-2 rounded-lg border border-[#EFECE5] bg-[#F2EFE8] px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-[#E7E3DA]"
            >
              <Download className="h-4 w-4" /> Download Report
            </button>
          </div>
        </div>
      ) : null}

      <PageFilters
        fields={filterFields}
        values={filters}
        isOpen={isFilterPanelOpen}
        onApply={(values) => { setFilters(values); setPage(1) }}
        onClear={() => { setFilters({}); setPage(1) }}
        onClose={() => setIsFilterPanelOpen(false)}
      />

      {tabs}

      <div className="overflow-x-auto rounded-lg border border-[#EFECE5] bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-[#F2EFE8] text-left text-xs uppercase tracking-wider text-gray-600">
            <tr>
              <th className="border-r border-[#D1D5DB] px-4 py-3">Quotation ID</th>
              <th className="border-r border-[#D1D5DB] px-4 py-3">Created By</th>
              <th className="border-r border-[#D1D5DB] px-4 py-3">Customer Name</th>
              <th className="border-r border-[#D1D5DB] px-4 py-3">Contact Person</th>
              <th className="border-r border-[#D1D5DB] px-4 py-3">Products</th>
              <th className="border-r border-[#D1D5DB] px-4 py-3">Grand Total</th>
              <th className="border-r border-[#D1D5DB] px-4 py-3">Created Date</th>
              <th className="border-r border-[#D1D5DB] px-4 py-3">Expected Closure</th>
              <th className="border-r border-[#D1D5DB] px-4 py-3">Delivery</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-sm text-gray-500">
                  Loading quotations…
                </td>
              </tr>
            ) : filteredQuotations.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-sm text-gray-500">
                  No quotations found.
                </td>
              </tr>
            ) : (
              pageData.map((quote) => (
                <tr key={quote._id} className="border-t border-[#EFECE5] bg-white">
                  <td className="border-r border-[#D1D5DB] px-4 py-3 font-medium text-gray-900">{quote.quotationId || quote.leadId || quote._id}</td>
                  <td className="border-r border-[#D1D5DB] px-4 py-3 text-gray-700">{getCreatorDisplayName(quote)}</td>
                  <td className="border-r border-[#D1D5DB] px-4 py-3 text-gray-700">{quote.companyName || '-'}</td>
                  <td className="border-r border-[#D1D5DB] px-4 py-3 text-gray-700">{quote.contactPerson || '-'}</td>
                  <td className="border-r border-[#D1D5DB] px-4 py-3 text-gray-700">{getProductNames(quote.products)}</td>
                  <td className="border-r border-[#D1D5DB] px-4 py-3 text-gray-700">{calculateGrandTotal(quote.products)}</td>
                  <td className="border-r border-[#D1D5DB] px-4 py-3 text-gray-700">{formatDate(quote.createdDate)}</td>
                  <td className="border-r border-[#D1D5DB] px-4 py-3 text-gray-700">{formatDate(quote.quotationDetails?.expectedClosure)}</td>
                  <td className="border-r border-[#D1D5DB] px-4 py-3 text-gray-700">{quote.quotationDetails?.delivery || '-'}</td>
                  <td className="px-4 py-3 text-gray-700"><ActionMenu moduleName="quotations" onView={() => handleOpenQuotationPdf(quote._id)} onEdit={() => navigate(`/sales/quotations/edit/${quote._id}`)} onDelete={() => handleDelete(quote._id)} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 px-2 text-sm text-gray-600">
        <div>{`Showing ${pageData.length} of ${filteredQuotations.length} entries`}</div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
            disabled={page <= 1}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-[#EFECE5] bg-white px-3 text-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span>{page} / {pageCount}</span>
          <button
            type="button"
            onClick={() => setPage((prev) => Math.min(prev + 1, pageCount))}
            disabled={page >= pageCount}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-[#EFECE5] bg-white px-3 text-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {quotationPendingDeletion ? (
        <div
          className={`fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 p-4 ${isDeletingQuotation ? '' : 'cursor-pointer'}`}
          aria-disabled={isDeletingQuotation || undefined}
          onClick={() => !isDeletingQuotation && setQuotationPendingDeletion(null)}
        >
          <div
            className="w-full max-w-[420px] rounded-xl border border-[#EFECE5] bg-white p-6 shadow-2xl cursor-default"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-quotation-title"
          >
            <p id="delete-quotation-title" className="text-base font-semibold text-gray-900">
              Are you sure you want to delete this quotation?
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setQuotationPendingDeletion(null)}
                disabled={isDeletingQuotation}
                className="rounded-lg border border-[#EFECE5] bg-[#F2EFE8] px-4 py-2 text-sm font-medium text-gray-700 hover:bg-[#E7E3DA] disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => { void confirmDelete() }}
                disabled={isDeletingQuotation}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast && <Toast message={toast} type="info" onClose={() => setToast(null)} />}
    </div>
  )
}
