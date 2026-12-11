'use client'

import PageTitle from '@/components/PageTitle'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Modal } from '@/components/modal'
import { Toast } from '@/components/toast'
import { deleteCustomer, fetchCustomers, type CustomerApiRecord, type CustomerImportResult } from '@/lib/customerApi'
import { PermissionGate } from '@/components/PermissionGate'
import { ActionMenu } from '@/components/ActionMenu'
import {
  Search,
  Plus,
  Download,
  ChevronLeft,
  ChevronRight,
  Building2,
} from 'lucide-react'

interface Customer {
  id: string
  customerId: string
  companyName: string
  customerName: string
  contactName: string
  email: string
  phone: string
  status: 'Active' | 'Inactive'
  accountType: string
  createdBy: string
  createdAt: string
  notes: string
  address: string
  location: string
  gst: string
}

const PAGE_SIZE = 20
const tableCellClass = 'px-6 py-3 border-r border-[#D1D5DB]'

export default function CustomersPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [createdByFilter, setCreatedByFilter] = useState('all')
  const [createdDateFilter, setCreatedDateFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [accountTypeFilter, setAccountTypeFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [totalPages, setTotalPages] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [pendingDeleteCustomer, setPendingDeleteCustomer] = useState<Customer | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const searchTimeoutRef = useRef<number | null>(null)
  const [showToast, setShowToast] = useState(false)
  const [toastMessage, setToastMessage] = useState('')
  const [toastType, setToastType] = useState<'success' | 'error' | 'info'>('success')
  const [uploadFeedback, setUploadFeedback] = useState<CustomerImportResult | null>(null)
  const customerCacheRef = useRef<Map<string, { data: Customer[]; totalPages: number; totalCount: number }>>(new Map())

  const notify = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToastMessage(message)
    setToastType(type)
    setShowToast(true)
  }, [])

  useEffect(() => {
    const state = location.state as { customerUploadSummary?: CustomerImportResult } | null
    if (!state?.customerUploadSummary) return
    setUploadFeedback(state.customerUploadSummary)
    navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  const loadCustomers = useCallback(async (
    nextPage: number,
    nextPageSize: number,
    nextSearch: string,
    nextCreatedBy: string,
    nextStatus: string,
    nextAccountType: string,
    nextDate: string,
  ) => {
    const cacheKey = JSON.stringify({
      search: nextSearch.trim(),
      page: nextPage,
      limit: nextPageSize,
      createdBy: nextCreatedBy,
      status: nextStatus,
      accountType: nextAccountType,
      createdDate: nextDate,
    })

    const cachedResponse = customerCacheRef.current.get(cacheKey)
    if (cachedResponse) {
      setCustomers(cachedResponse.data)
      setTotalPages(cachedResponse.totalPages)
      setTotalCount(cachedResponse.totalCount)
      return
    }

    setIsLoading(true)
    try {
      const response = await fetchCustomers({
        search: nextSearch,
        page: nextPage,
        limit: nextPageSize,
        createdBy: nextCreatedBy,
        status: nextStatus,
        accountType: nextAccountType,
        createdDate: nextDate,
      })
      const nextCustomers = (response.data || []).map(mapApiCustomer)
      const nextPagination = {
        totalPages: response.pagination?.totalPages || 1,
        totalCount: response.pagination?.total || 0,
      }

      customerCacheRef.current.set(cacheKey, {
        data: nextCustomers,
        totalPages: nextPagination.totalPages,
        totalCount: nextPagination.totalCount,
      })

      setCustomers(nextCustomers)
      setTotalPages(nextPagination.totalPages)
      setTotalCount(nextPagination.totalCount)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to load customers', 'error')
    } finally {
      setIsLoading(false)
    }
  }, [page, pageSize, searchQuery, createdByFilter, statusFilter, accountTypeFilter, createdDateFilter, notify])

  useEffect(() => {
    if (searchTimeoutRef.current) window.clearTimeout(searchTimeoutRef.current)

    searchTimeoutRef.current = window.setTimeout(() => {
      void loadCustomers(page, pageSize, searchQuery, createdByFilter, statusFilter, accountTypeFilter, createdDateFilter)
    }, 500)

    return () => {
      if (searchTimeoutRef.current) window.clearTimeout(searchTimeoutRef.current)
    }
  }, [page, pageSize, searchQuery, createdByFilter, createdDateFilter, statusFilter, accountTypeFilter, loadCustomers])

  const createdByOptions = useMemo(() => Array.from(new Set(customers.map((customer) => customer.createdBy).filter(Boolean))).sort(), [customers])
  const accountTypeOptions = useMemo(() => Array.from(new Set(customers.map((customer) => customer.accountType).filter(Boolean))).sort(), [customers])
  const summaryText = useMemo(() => {
    if (totalCount === 0) return 'Showing 0 to 0 of 0 entries'
    return `Showing ${(page - 1) * pageSize + 1} to ${Math.min(page * pageSize, totalCount)} of ${totalCount} entries`
  }, [page, pageSize, totalCount])

  useEffect(() => {
    setPage(1)
  }, [searchQuery, createdByFilter, createdDateFilter, statusFilter, accountTypeFilter, pageSize])

  const handleOpenDetails = useCallback((customer: Customer) => {
    navigate(`/sales/customers/${encodeURIComponent(customer.id)}`)
  }, [navigate])

  const handleAddNew = useCallback(() => navigate('/customers/new'), [navigate])
  const handleEdit = useCallback((customer: Customer) => navigate(`/customers/edit/${customer.id}`), [navigate])

  const handleDelete = useCallback(async () => {
    if (!pendingDeleteCustomer) return
    setIsDeleting(true)
    try {
      await deleteCustomer(pendingDeleteCustomer.id)
      customerCacheRef.current.clear()
      setPendingDeleteCustomer(null)
      await loadCustomers(page, pageSize, searchQuery, createdByFilter, statusFilter, accountTypeFilter, createdDateFilter)
      notify('Customer deleted')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to delete customer', 'error')
    } finally {
      setIsDeleting(false)
    }
  }, [accountTypeFilter, createdByFilter, createdDateFilter, loadCustomers, page, pageSize, pendingDeleteCustomer, searchQuery, statusFilter, notify])

  const handleDownloadReport = useCallback(() => {
    const rows = customers.map((customer) => [
      customer.companyName,
      customer.customerName,
      customer.email,
      customer.phone,
      customer.status,
      customer.accountType,
      customer.createdBy,
      customer.createdAt,
    ])

    const csv = [
      ['Customer name', 'Contact name', 'Email', 'Phone', 'Status', 'Account type', 'Created by', 'Created date'],
      ...rows,
    ]
      .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))
      .join('\n')

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'customer-report.csv'
    link.click()
    URL.revokeObjectURL(url)
  }, [customers])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <PageTitle>
            Customers
          </PageTitle>
          <p className="text-gray-600">
            {/* Manage customer accounts and contacts in one place. */}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center justify-end gap-2 xl:w-auto">
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search"
              className="w-full rounded-lg border border-[#EFECE5] bg-white py-2 pl-9 pr-3 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
            />
          </div>
          <button
            onClick={handleDownloadReport}
            className="flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-[#EFECE5] bg-[#F2EFE8] px-4 text-sm font-medium text-gray-700 transition hover:bg-[#E7E3DA]"
          >
            <Download className="h-4 w-4" />
            Download Report
          </button>
          <PermissionGate moduleName="customers" action="create">
            <button
              onClick={handleAddNew}
              className="flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-[#111827] px-4 text-sm font-medium text-white transition hover:bg-[#1E293B]"
            >
              <Plus className="h-4 w-4" />
              Add New
            </button>
          </PermissionGate>
        </div>
      </div>

      {uploadFeedback ? (
        <section className={`rounded-lg border px-4 py-3 text-sm ${uploadFeedback.failed ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-green-200 bg-green-50 text-green-800'}`} role="status">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold">
                Customer upload complete: {uploadFeedback.imported} imported, {uploadFeedback.failed} failed.
              </p>
              {uploadFeedback.errors.length ? (
                <ul className="mt-2 list-inside list-disc space-y-1">
                  {uploadFeedback.errors.slice(0, 10).map((error, index) => (
                    <li key={`${error.row}-${index}`}>Row {error.row}: {error.message}</li>
                  ))}
                </ul>
              ) : null}
              {uploadFeedback.errors.length > 10 ? <p className="mt-1">And {uploadFeedback.errors.length - 10} more row errors.</p> : null}
            </div>
            <button type="button" onClick={() => setUploadFeedback(null)} className="text-sm font-medium underline">Dismiss</button>
          </div>
        </section>
      ) : null}

      <div className="rounded-lg border border-[#EFECE5] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap gap-3">
          <label className="min-w-[160px] flex-1">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-500">Created by</span>
            <select className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]" value={createdByFilter} onChange={(event) => setCreatedByFilter(event.target.value)}>
              <option value="all">All</option>
              {createdByOptions.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>

          <label className="min-w-[160px] flex-1">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-500">Created date</span>
            <select className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]" value={createdDateFilter} onChange={(event) => setCreatedDateFilter(event.target.value)}>
              <option value="all">All</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="last7days">Last 7 days</option>
              <option value="last30days">Last 30 days</option>
              <option value="thismonth">This month</option>
            </select>
          </label>

          <label className="min-w-[160px] flex-1">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-500">Status</span>
            <select className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="all">All</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </label>

          <label className="min-w-[160px] flex-1">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-500">Account type</span>
            <select className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]" value={accountTypeFilter} onChange={(event) => setAccountTypeFilter(event.target.value)}>
              <option value="all">All</option>
              {accountTypeOptions.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-6 overflow-hidden rounded-lg border border-[#EFECE5]">
          {isLoading ? (
            <div className="space-y-2 py-8">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="h-12 animate-pulse rounded-md bg-[#F2EFE8]" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#EFECE5] bg-[#F2EFE8]">
                    <th className={tableCellClass + ' text-left text-xs font-semibold uppercase tracking-wider text-gray-600'}>Customer ID</th>
                    <th className={tableCellClass + ' text-left text-xs font-semibold uppercase tracking-wider text-gray-600'}>Created by</th>
                    <th className={tableCellClass + ' text-left text-xs font-semibold uppercase tracking-wider text-gray-600'}>Customer name</th>
                    <th className={tableCellClass + ' text-left text-xs font-semibold uppercase tracking-wider text-gray-600'}>Contact name</th>
                    <th className={tableCellClass + ' text-left text-xs font-semibold uppercase tracking-wider text-gray-600'}>Contact email</th>
                    <th className={tableCellClass + ' text-left text-xs font-semibold uppercase tracking-wider text-gray-600'}>Contact number</th>
                    <th className={tableCellClass + ' text-left text-xs font-semibold uppercase tracking-wider text-gray-600'}>Account type</th>
                    <th className={tableCellClass + ' text-left text-xs font-semibold uppercase tracking-wider text-gray-600'}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.length > 0 ? (
                    customers.map((customer) => (
                      <CustomerTableRow
                        key={customer.id}
                        customer={customer}
                        onOpen={handleOpenDetails}
                        onEdit={handleEdit}
                        onDelete={(customer) => setPendingDeleteCustomer(customer)}
                      />
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8} className="px-6 py-16 text-center text-gray-500 border-r border-[#D1D5DB]">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Building2 className="h-8 w-8 text-gray-300" />
                          <p>No customers found.</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE5] pt-4">
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <span>Show</span>
            <select className="rounded border border-[#EFECE5] bg-white px-2 py-1.5 text-sm text-gray-700" value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
            <span>entries</span>
          </div>
          <div className="text-sm text-gray-500">{summaryText}</div>
          <div className="flex items-center gap-2">
            <button
              className="rounded border border-[#EFECE5] bg-white p-2 text-gray-600 disabled:opacity-50"
              disabled={page === 1}
              onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm text-gray-600">Page {page} of {totalPages}</span>
            <button
              className="rounded border border-[#EFECE5] bg-white p-2 text-gray-600 disabled:opacity-50"
              disabled={page === totalPages}
              onClick={() => setPage((prev) => Math.min(prev + 1, totalPages))}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <Modal
        isOpen={!!pendingDeleteCustomer}
        onClose={() => !isDeleting && setPendingDeleteCustomer(null)}
        title="Delete customer"
        footer={(
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setPendingDeleteCustomer(null)} disabled={isDeleting} className="rounded-lg border border-[#EFECE5] bg-[#F2EFE8] px-4 py-2 text-sm font-medium text-gray-700 disabled:opacity-50">
              Cancel
            </button>
            <button type="button" onClick={() => void handleDelete()} disabled={isDeleting} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">
              {isDeleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        )}
      >
        <p className="text-sm text-gray-700">Are you sure to delete this customer?</p>
      </Modal>

      {showToast && <Toast message={toastMessage} type={toastType} onClose={() => setShowToast(false)} />}
    </div>
  )
}

function mapApiCustomer(customer: CustomerApiRecord): Customer {
  const primaryContact = customer.contacts?.[0]
  return {
    id: customer._id,
    customerId: customer.customerId || '',
    companyName: customer.companyName || customer.customerName || 'Untitled Customer',
    customerName: customer.customerName || customer.companyName || 'Untitled Customer',
    contactName: primaryContact?.name || customer.customerName || '',
    email: primaryContact?.email || customer.email || '',
    phone: primaryContact?.phone || customer.phone || '',
    status: customer.status || 'Active',
    accountType: customer.accountType || 'Individual',
    createdBy: customer.createdBy || 'Admin',
    createdAt: customer.createdAt ? new Date(customer.createdAt).toISOString().slice(0, 10) : '',
    notes: customer.notes || '',
    address: customer.billToAddress?.addressLine1 || '',
    location: customer.billToAddress?.city || customer.state || '',
    gst: customer.gstNumber || '',
  }
}

function matchesCreatedDate(createdAt: string, filter: string) {
  if (!createdAt || filter === 'all') return true

  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) return true

  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = new Date(startOfToday)
  yesterday.setDate(yesterday.getDate() - 1)
  const last7Days = new Date(startOfToday)
  last7Days.setDate(last7Days.getDate() - 6)
  const last30Days = new Date(startOfToday)
  last30Days.setDate(last30Days.getDate() - 29)
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

  switch (filter) {
    case 'today':
      return date >= startOfToday
    case 'yesterday':
      return date >= yesterday && date < startOfToday
    case 'last7days':
      return date >= last7Days
    case 'last30days':
      return date >= last30Days
    case 'thismonth':
      return date >= startOfMonth
    default:
      return true
  }
}

const CustomerTableRow = memo(function CustomerTableRow({
  customer,
  onOpen,
  onEdit,
  onDelete,
}: {
  customer: Customer
  onOpen: (customer: Customer) => void
  onEdit: (customer: Customer) => void
  onDelete: (customer: Customer) => void
}) {
  return (
    <tr className="border-b border-[#F2EFE8] transition-colors hover:bg-[#F2EFE8]">
      <td className={`${tableCellClass.replace('py-3','py-4')} text-sm font-semibold`}>
        <button
          type="button"
          onClick={() => onOpen(customer)}
          className="text-blue-700 underline-offset-2 hover:underline"
          aria-label={`View details for ${customer.customerId || customer.companyName}`}
        >
          {customer.customerId || 'View'}
        </button>
      </td>
      <td className={`${tableCellClass.replace('py-3','py-4')} text-sm text-gray-700`}>{customer.createdBy || 'Admin'}</td>
      <td className={`${tableCellClass.replace('py-3','py-4')} text-sm text-gray-700`}>{customer.companyName}</td>
      <td className={`${tableCellClass.replace('py-3','py-4')} text-sm text-gray-700`}>{customer.contactName}</td>
      <td className={`${tableCellClass.replace('py-3','py-4')} text-sm text-gray-700`}>{customer.email}</td>
      <td className={`${tableCellClass.replace('py-3','py-4')} text-sm text-gray-700`}>{customer.phone}</td>
      <td className={`${tableCellClass.replace('py-3','py-4')} text-sm text-gray-700`}>{customer.accountType}</td>
      <td className={`${tableCellClass.replace('py-3','py-4')}`}>
        <ActionMenu moduleName="customers" onView={() => onOpen(customer)} onEdit={() => onEdit(customer)} onDelete={() => onDelete(customer)} />
      </td>
    </tr>
  )
})
