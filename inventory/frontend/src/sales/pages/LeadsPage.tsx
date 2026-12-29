'use client'

import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import {
  Search,
  Plus,
  Download,
  Activity,
  BarChart3,
  Sparkles,
  Clock3,
  Flame,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Users,
  FileText,
  Calendar,
  CheckCircle2,
  XCircle,
} from 'lucide-react'
import { StatCard } from '@/sales/components/stat-card'
import { LeadDetailsDrawer } from '@/sales/components/LeadDetailsDrawer'
import { PermissionGate } from '@/sales/components/PermissionGate'
import { ActionMenu } from '@/sales/components/ActionMenu'
import { Toast } from '@/sales/components/toast'
import { PageFilters, PageFiltersToggle, type PageFilterField, type PageFilterValues } from '@/sales/components/PageFilters'
import { fetchLeadById, fetchLeads, moveLeadToActivity, moveLeadToFunnel, generateLeadQuotation, convertLeadToCustomer, scrapLead, deleteLead, updateLead, type LeadRecord } from '@/sales/lib/leadApi'
import { fetchEmployees, type EmployeeRecord } from '@/sales/lib/employeeApi'
import { clearApiCache } from '@/sales/lib/apiCache'
import { announceNotificationsUpdated } from '@/sales/lib/notificationApi'
import { downloadExcelReport } from '@/lib/downloadExcelReport'

interface LeadsPageProps {
  pageTitle?: string
  addButtonLabel?: string
  onAddButtonClick?: () => void
  showAddButton?: boolean
}

const statusColors: Record<string, string> = {
  New: 'bg-blue-100 text-blue-700',
  Contacted: 'bg-sky-100 text-sky-700',
  'Follow-up': 'bg-amber-100 text-amber-700',
  Interested: 'bg-violet-100 text-violet-700',
  Qualified: 'bg-emerald-100 text-emerald-700',
  'Proposal Sent': 'bg-purple-100 text-purple-700',
  Negotiation: 'bg-orange-100 text-orange-700',
  Won: 'bg-green-100 text-green-700',
  Lost: 'bg-red-100 text-red-700',
  Scrapped: 'bg-gray-100 text-gray-700',
}

const PAGE_SIZE = 8
const tableCellClass = 'px-4 py-3 border-r border-[#D1D5DB]'

export default function LeadsPage({
  pageTitle = 'Lead Management',
  addButtonLabel = 'Add Lead',
  onAddButtonClick,
  showAddButton = true,
}: LeadsPageProps) {
  console.log('LeadsPage Started')
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const kpiFilter = searchParams.get('kpi') || 'all'
  const searchParam = searchParams.get('search') || ''
  const selectedRecordId = searchParams.get('recordId')
  const [leads, setLeads] = useState<LeadRecord[]>([])
  const visibleLeads = leads
  const [selectedLead, setSelectedLead] = useState<LeadRecord | null>(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<LeadRecord | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [employees, setEmployees] = useState<EmployeeRecord[]>([])
  const [ownerTarget, setOwnerTarget] = useState<LeadRecord | null>(null)
  const [ownerMenuPosition, setOwnerMenuPosition] = useState<{ top: number; left: number } | null>(null)
  const [isAssigningOwner, setIsAssigningOwner] = useState(false)
  const [followUpTarget, setFollowUpTarget] = useState<LeadRecord | null>(null)
  const [followUpDate, setFollowUpDate] = useState('')
  const [followUpError, setFollowUpError] = useState('')
  const [isSchedulingFollowUp, setIsSchedulingFollowUp] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [filters, setFilters] = useState<PageFilterValues>({})
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(8)
  const [totalPages, setTotalPages] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const [toastType, setToastType] = useState<'success' | 'error' | 'info'>('info')
  const [isLoading, setIsLoading] = useState(false)
  const [isDownloading, setIsDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const loadLeads = useCallback(async () => {
    setIsLoading(true)
    try {
      if (selectedRecordId) {
        const selectedLead = await fetchLeadById(selectedRecordId)
        const selectedLeads = selectedLead ? [selectedLead] : []
        setLeads(selectedLeads)
        setTotalPages(1)
        setTotalCount(selectedLeads.length)
        setPage(1)
        return
      }
      if (['new-today', 'converted', 'scrapped'].includes(kpiFilter)) {
        const allRecords: LeadRecord[] = []
        let currentPage = 1
        let totalPages = 1
        do {
          const response = await fetchLeads({
            page: currentPage,
            limit: 100,
            search: searchQuery,
            assignedTo: filters.assignedTo || '',
            source: filters.source || '',
          })
          allRecords.push(...response.data)
          totalPages = response.pagination.totalPages || 1
          currentPage += 1
        } while (currentPage <= totalPages)

        const today = new Date().toDateString()
        const filteredRecords = allRecords.filter((lead) => {
          if (kpiFilter === 'new-today') {
            return Boolean(lead.createdDate && new Date(lead.createdDate).toDateString() === today)
          }
          if (kpiFilter === 'converted') return Boolean(lead.isConverted)
          return Boolean(lead.isScrapped)
        })
        setTotalCount(filteredRecords.length)
        setTotalPages(Math.max(1, Math.ceil(filteredRecords.length / limit)))
        setLeads(filteredRecords.slice((page - 1) * limit, page * limit))
        return
      }
      const params = { page, limit, search: searchQuery, assignedTo: filters.assignedTo || '', source: filters.source || '' }
      const response = await fetchLeads(params)
      setLeads(response.data)
      setTotalPages(response.pagination.totalPages)
      setTotalCount(response.pagination.total || 0)
    } catch {
      if (selectedRecordId) {
        setLeads([])
        setTotalCount(0)
      }
      setToast('Unable to load leads')
    } finally {
      setIsLoading(false)
    }
  }, [filters, kpiFilter, limit, page, searchQuery, selectedRecordId])

  useEffect(() => { void loadLeads() }, [loadLeads])

  useEffect(() => {
    setSearchQuery(searchParam)
  }, [searchParam])

  useEffect(() => {
    void fetchEmployees({ limit: 1000, status: 'Active' })
      .then((response) => setEmployees(response.data || []))
      .catch((error) => {
        console.error('Unable to load employees for lead assignment:', error)
        setToast('Unable to load employees')
      })
  }, [])

  useEffect(() => { setPage(1) }, [searchQuery, filters])
  useEffect(() => {
    if (!searchParam) setSearchQuery('')
    setFilters({})
    setPage(1)
  }, [kpiFilter, searchParam])

  const navigateToKpi = useCallback((path: string) => {
    navigate(path)
  }, [navigate])

  const assignedOptions = useMemo(() => {
    const employeeNames = employees
      .map((employee) => employee.employeeName || employee.fullName || employee.email)
      .filter((name): name is string => Boolean(name?.trim()))
    const leadNames = leads
      .map((lead) => lead.assignedTo?.trim())
      .filter((name): name is string => Boolean(name && name !== 'Unassigned'))
    const includesUnassigned = leads.some((lead) => !lead.assignedTo?.trim() || lead.assignedTo === 'Unassigned')
    return Array.from(new Set([
      ...employeeNames,
      ...leadNames,
      ...(filters.assignedTo && filters.assignedTo !== 'Unassigned' ? [filters.assignedTo] : []),
      ...(includesUnassigned || filters.assignedTo === 'Unassigned' ? ['Unassigned'] : []),
    ])).sort((a, b) => a.localeCompare(b))
  }, [employees, filters.assignedTo, leads])

  const sourceOptions = useMemo(() => Array.from(new Set([
    ...leads.map((lead) => lead.sourceOfLead?.trim()).filter((source): source is string => Boolean(source)),
    ...(filters.source ? [filters.source] : []),
  ])).sort((a, b) => a.localeCompare(b)), [filters.source, leads])

  const filterFields: PageFilterField[] = [
    { key: 'assignedTo', label: 'Assigned To', type: 'select', options: assignedOptions },
    { key: 'source', label: 'Source', type: 'select', options: sourceOptions },
  ]

  const handleDownloadReport = async () => {
    setIsDownloading(true)
    setDownloadError(null)
    try {
      const allLeads: LeadRecord[] = []
      let currentPage = 1
      let totalReportPages = 1
      do {
        const response = await fetchLeads({
          page: currentPage,
          limit: 100,
          search: searchQuery,
          assignedTo: filters.assignedTo || '',
          source: filters.source || '',
        })
        allLeads.push(...response.data)
        totalReportPages = response.pagination.totalPages || 1
        currentPage += 1
      } while (currentPage <= totalReportPages)

      if (!allLeads.length) {
        setDownloadError('There are no leads to download.')
        return
      }

      const includeStatus = allLeads.some((lead) => Boolean(lead.leadStatus))
      const headers = ['SL No.', 'Lead ID', 'Company', 'Contact', 'Email', 'Source', 'Assigned To', ...(includeStatus ? ['Status'] : [])]
      const rows = allLeads.map((lead, index) => [
        index + 1,
        String(lead.leadId || lead._id.slice(-6)),
        lead.companyName || '',
        lead.contactPerson || '',
        lead.email || '',
        lead.sourceOfLead || '',
        lead.assignedTo || '',
        ...(includeStatus ? [lead.leadStatus || ''] : []),
      ])

      await downloadExcelReport({
        fileName: 'leads-report.xlsx',
        sheetName: 'Leads',
        headers,
        rows,
        textColumns: [1],
        centerColumns: includeStatus ? [0, 1, 7] : [0, 1],
        leftColumns: [2, 3, 4, 5, 6],
        wrapColumns: [2, 3, 4, 6],
        wideColumns: [2, 4, 6],
        columnWidths: includeStatus ? [8, 18, 34, 24, 34, 20, 28, 16] : [8, 18, 34, 24, 34, 20, 28],
      })
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : 'Unable to download leads report.')
    } finally {
      setIsDownloading(false)
    }
  }

  const handleAction = async (action: string, lead: LeadRecord, anchorRect?: DOMRect) => {
    try {
      if (action === 'view') {
        setSelectedLead(lead)
        setIsDrawerOpen(true)
      }
      if (action === 'delete') {
        setDeleteTarget(lead)
      }
      if (action === 'edit') navigate(`/sales/leads/edit/${lead._id}`)
      if (action === 'owner') {
        if (anchorRect) {
          const menuWidth = 224
          const menuHeight = 280
          setOwnerMenuPosition({
            top: Math.max(8, Math.min(anchorRect.bottom + 4, window.innerHeight - menuHeight - 8)),
            left: Math.max(8, Math.min(anchorRect.right - menuWidth, window.innerWidth - menuWidth - 8)),
          })
        }
        setOwnerTarget(lead)
        return
      }
      if (action === 'followup') {
        setFollowUpTarget(lead)
        setFollowUpDate(lead.followUpDate?.slice(0, 10) || '')
        setFollowUpError('')
        return
      }
      if (action === 'activity') {
        try {
          // attempt to mark lead as moved to activity on the server, but do not block navigation
          await moveLeadToActivity(lead._id)
          setToast('Lead moved to activity')
        } catch (error) {
          // log and continue — still navigate so user can create activity manually
          // this prevents the UI "Action failed" when the server call has an error
          // keeping the original lead data intact and usable in the Activity form
          // for debugging, print the error to console
          // eslint-disable-next-line no-console
          console.error('moveLeadToActivity failed:', error)
          setToast('Proceeding to Activity form')
        }

        navigate('/sales/activities/new', {
          state: {
            lead,
            source: 'lead-management',
          },
        })

        return
      }
      if (action === 'funnel') { await moveLeadToFunnel(lead._id); setToast('Lead moved to funnel'); await loadLeads() }
      if (action === 'quotation') { await generateLeadQuotation(lead._id); setToast('Quotation generated'); await loadLeads() }
      if (action === 'convert') { await convertLeadToCustomer(lead._id); setToast('Lead converted to customer'); await loadLeads() }
      if (action === 'scrap') { const reason = window.prompt('Enter scrap reason', 'No reason provided') || 'No reason provided'; await scrapLead(lead._id, reason); setToast('Lead scrapped'); await loadLeads() }
      // reload current page after actions that change state
      if (['activity', 'funnel', 'quotation', 'convert', 'scrap'].includes(action)) {
        await loadLeads()
      }
    } catch {
      setToast('Action failed')
    }
  }

  const handleScheduleFollowUp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!followUpTarget) return
    if (!followUpDate) {
      setFollowUpError('Please select a follow-up date.')
      return
    }

    setFollowUpError('')
    setIsSchedulingFollowUp(true)
    try {
      await updateLead(followUpTarget._id, { followUpDate })
      setLeads((prev) => prev.map((item) => (
        item._id === followUpTarget._id ? { ...item, followUpDate } : item
      )))
      clearApiCache()
      announceNotificationsUpdated()
      setFollowUpTarget(null)
      setToastType('success')
      setToast('Follow-up scheduled')
    } catch (error) {
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message
        : error instanceof Error ? error.message : undefined
      const errorMessage = message || 'Unable to schedule follow-up'
      setFollowUpError(errorMessage)
      setToastType('error')
      setToast(errorMessage)
    } finally {
      setIsSchedulingFollowUp(false)
    }
  }

  const metrics = useMemo(() => {
    const total = leads.length
    const newToday = leads.filter((lead) => (lead.createdDate ? new Date(lead.createdDate).toDateString() === new Date().toDateString() : false)).length
    const pending = leads.filter((lead) => (lead.leadStatus || 'New') === 'Follow-up' || (lead.leadStatus || 'New') === 'New').length
    const hot = leads.filter((lead) => (lead.leadScore || 0) > 80).length
    const followUps = leads.filter((lead) => (lead.followUpDate || '').length > 0).length
    const activities = leads.filter((lead) => (lead.timeline || []).length > 0).length
    const funnels = leads.filter((lead) => ['Qualified', 'Proposal Sent', 'Negotiation', 'Won'].includes(lead.leadStatus || 'New')).length
    const quotations = leads.filter((lead) => (lead.leadStatus || 'New') === 'Proposal Sent').length
    const converted = leads.filter((lead) => lead.isConverted).length
    const scrapped = leads.filter((lead) => lead.isScrapped).length
    return { total, newToday, pending, hot, followUps, activities, funnels, quotations, converted, scrapped }
  }, [leads])

  return (
    <div className="space-y-6">
      
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="crm-page-heading">{pageTitle}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-72">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search lead" className="w-full rounded-lg border border-[#EFECE5] bg-white py-2 pl-9 pr-3 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]" />
          </div>
          {!selectedRecordId ? (
            <PageFiltersToggle isOpen={isFilterPanelOpen} onClick={() => setIsFilterPanelOpen((open) => !open)} />
          ) : null}
          <button type="button" onClick={() => navigate('/sales/leads/analytics')} className="flex items-center gap-2 rounded-lg border border-[#EFECE5] bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-[#F2EFE8]">
            <BarChart3 className="h-4 w-4 text-blue-600" /> Analytics
          </button>
          {selectedRecordId ? (
            <button type="button" onClick={() => { const next = new URLSearchParams(searchParams); next.delete('recordId'); setSearchParams(next) }} className="rounded-lg border border-[#EFECE5] bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-[#F2EFE8]">
              Show all leads
            </button>
          ) : null}
          <button type="button" onClick={() => void handleDownloadReport()} disabled={isDownloading} className="flex items-center gap-2 rounded-lg border border-[#EFECE5] bg-[#F2EFE8] px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-[#E7E3DA] disabled:opacity-60">
            <Download className="h-4 w-4" /> {isDownloading ? 'Downloading...' : 'Download Report'}
          </button>
          {showAddButton && <PermissionGate moduleName="leads" action="create">
            <button onClick={() => (onAddButtonClick ? onAddButtonClick() : navigate('/sales/leads/new'))} className="flex items-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1E293B]">
              <Plus className="h-4 w-4" /> {addButtonLabel}
            </button>
          </PermissionGate>}
        </div>
      </div>

      {!selectedRecordId ? (
        <PageFilters
          fields={filterFields}
          values={filters}
          isOpen={isFilterPanelOpen}
          onApply={(nextFilters) => { setFilters(nextFilters); setPage(1) }}
          onClear={() => { setFilters({}); setPage(1) }}
          onClose={() => setIsFilterPanelOpen(false)}
        />
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard labelClassName="stat-card-label-increased" icon={BarChart3} label="Total Leads" value={metrics.total} iconBg="bg-blue-50" iconColor="text-blue-600" onClick={() => navigateToKpi('/sales/leads?kpi=all')} />
        <StatCard labelClassName="stat-card-label-increased" icon={Sparkles} label="New Leads Today" value={metrics.newToday} iconBg="bg-orange-50" iconColor="text-orange-600" onClick={() => navigateToKpi('/sales/leads?kpi=new-today')} />
        {/* <StatCard icon={Clock3} label="Pending Leads" value={metrics.pending} description="Awaiting attention" iconBg="bg-amber-100" iconColor="text-amber-700" /> */}
        {/* <StatCard icon={Flame} label="Hot Leads" value={metrics.hot} description="Score above 80" iconBg="bg-rose-100" iconColor="text-rose-700" /> */}
        <StatCard labelClassName="stat-card-label-increased" icon={RefreshCw} label="Follow-ups Today" value={metrics.followUps} iconBg="bg-orange-50" iconColor="text-orange-600" onClick={() => {
          const date = new Date()
          const today = `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, '0')}-${`${date.getDate()}`.padStart(2, '0')}`
          navigateToKpi(`/sales/calendar?view=followups-today&date=${today}`)
        }} />
        <StatCard labelClassName="stat-card-label-increased" icon={Activity} label="Total Activities Generated" value={metrics.activities} iconBg="bg-blue-50" iconColor="text-blue-600" onClick={() => navigateToKpi('/sales/activities')} />
        <StatCard labelClassName="stat-card-label-increased" icon={Users} label="Total Funnels Generated" value={metrics.funnels} iconBg="bg-violet-50" iconColor="text-violet-600" onClick={() => navigateToKpi('/sales/funnels')} />
        <StatCard labelClassName="stat-card-label-increased" icon={FileText} label="Total Quotations Generated" value={metrics.quotations} iconBg="bg-violet-50" iconColor="text-violet-600" onClick={() => navigateToKpi('/sales/quotations/all')} />
        <StatCard labelClassName="stat-card-label-increased" icon={CheckCircle2} label="Converted Leads" value={metrics.converted} iconBg="bg-green-50" iconColor="text-green-600" onClick={() => navigateToKpi('/sales/leads?kpi=converted')} />
        <StatCard labelClassName="stat-card-label-increased" icon={XCircle} label="Scrapped Leads" value={metrics.scrapped} iconBg="bg-rose-50" iconColor="text-rose-600" onClick={() => navigateToKpi('/sales/leads?kpi=scrapped')} />
      </div>

      <div className="rounded-lg border border-[#EFECE5] bg-white p-6 shadow-sm">
        <div className="overflow-x-auto rounded-lg border border-[#EFECE5]">
          {isLoading ? <div className="p-8 text-center text-sm text-gray-500">Loading leads…</div> : (
            <table className="min-w-full text-sm">
              <thead className="bg-[#F2EFE8] text-left text-xs uppercase tracking-wider text-gray-600">
                <tr>
                  <th className={tableCellClass}>Lead ID</th>
                  <th className={tableCellClass}>Company</th>
                  <th className={tableCellClass}>Contact</th>
                  <th className={tableCellClass}>Email</th>
                  <th className={tableCellClass}>Source</th>
                  <th className={tableCellClass}>Assigned To</th>
                  <th className={tableCellClass}>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleLeads.map((lead) => (
                  <tr key={lead._id} className="border-t border-[#EFECE5] bg-white">
                    <td className={`${tableCellClass} font-semibold text-gray-900`}>{lead.leadId || lead._id.slice(-6)}</td>
                    <td className={`${tableCellClass} text-gray-700`}>{lead.companyName}</td>
                    <td className={`${tableCellClass} text-gray-700`}>{lead.contactPerson}</td>
                    <td className={`${tableCellClass} text-gray-700`}>{lead.email}</td>
                    <td className={`${tableCellClass} text-gray-700`}>{lead.sourceOfLead || 'Manual'}</td>
                    <td className={`${tableCellClass} text-gray-700`}>{lead.assignedTo || 'Unassigned'}</td>
                    <td className={tableCellClass}>
                      <ActionMenu moduleName="leads" onView={() => void handleAction('view', lead)} onEdit={() => void handleAction('edit', lead)} onDelete={() => void handleAction('delete', lead)}>
                        {(closeMenu, buttonRect) => (
                          <>
                            <button type="button" role="menuitem" onClick={() => { closeMenu(); void handleAction('owner', lead, buttonRect) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-[#F2EFE8]"><Users className="h-4 w-4" /> Assign Owner</button>
                            <button type="button" role="menuitem" onClick={() => { closeMenu(); void handleAction('followup', lead) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-[#F2EFE8]"><Calendar className="h-4 w-4" /> Schedule Follow-up</button>
                            <button type="button" role="menuitem" onClick={() => { closeMenu(); void handleAction('activity', lead) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-[#F2EFE8]"><Calendar className="h-4 w-4" /> Move To Activity</button>
                            <button type="button" role="menuitem" onClick={() => { closeMenu(); void handleAction('convert', lead) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-[#F2EFE8]"><CheckCircle2 className="h-4 w-4" /> Convert To Customer</button>
                            <button type="button" role="menuitem" onClick={() => { closeMenu(); void handleAction('scrap', lead) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-[#F2EFE8]"><XCircle className="h-4 w-4" /> Scrap Lead</button>
                          </>
                        )}
                      </ActionMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between text-sm text-gray-600">
          <span>Showing {visibleLeads.length} of {totalCount} leads</span>
          <div className="flex items-center gap-2">
            <button onClick={() => setPage((prev) => Math.max(1, prev - 1))} className="rounded border border-[#EFECE5] p-2 hover:bg-[#F2EFE8]" disabled={page === 1}><ChevronLeft className="h-4 w-4" /></button>
            <span className="rounded bg-[#F2EFE8] px-3 py-1 text-sm font-medium text-gray-700">{page} / {totalPages}</span>
            <button onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))} className="rounded border border-[#EFECE5] p-2 hover:bg-[#F2EFE8]" disabled={page === totalPages}><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </div>

      {ownerTarget && ownerMenuPosition ? createPortal(
        <div
          className="fixed z-[9999] w-56 overflow-y-auto rounded-lg border border-[#EFECE5] bg-white p-2 shadow-xl"
          style={{ top: ownerMenuPosition.top, left: ownerMenuPosition.left, maxHeight: '250px' }}
        >
          <div className="border-b border-[#EFECE5] px-3 py-2 text-sm font-semibold text-gray-700">Assign Owner</div>
          {employees.length ? employees.map((employee) => (
            <button
              key={employee._id}
              type="button"
              disabled={isAssigningOwner}
              onClick={async () => {
                if (!ownerTarget) return
                setIsAssigningOwner(true)
                try {
                  await updateLead(ownerTarget._id, { assignedTo: employee.employeeName || employee.fullName || employee.email })
                  setOwnerTarget(null)
                  setOwnerMenuPosition(null)
                  setToast('Owner assigned')
                  clearApiCache()
                  await loadLeads()
                } catch (error) {
                  console.error('Assign owner error:', error)
                  setToast('Unable to assign owner')
                } finally {
                  setIsAssigningOwner(false)
                }
              }}
              className="flex w-full items-center rounded px-3 py-2 text-left text-sm text-gray-700 hover:bg-[#F2EFE8] disabled:opacity-60"
            >
              {employee.employeeName || employee.fullName || employee.email}
            </button>
          )) : <div className="px-3 py-2 text-sm text-gray-500">No active employees found.</div>}
        </div>,
        document.body,
      ) : null}

      <LeadDetailsDrawer
        lead={selectedLead}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
      />

      {followUpTarget ? createPortal(
        <div
          className={`fixed inset-0 z-[10002] flex items-center justify-center bg-black/40 p-4 ${isSchedulingFollowUp ? '' : 'cursor-pointer'}`}
          aria-disabled={isSchedulingFollowUp || undefined}
          onClick={(event) => {
            if (event.target === event.currentTarget && !isSchedulingFollowUp) {
              setFollowUpTarget(null)
              setFollowUpError('')
            }
          }}
        >
          <form
            onSubmit={handleScheduleFollowUp}
            className="w-full max-w-md rounded-xl border border-[#EFECE5] bg-white p-6 shadow-2xl sm:p-7 cursor-default"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="schedule-follow-up-title"
          >
            <h2 id="schedule-follow-up-title" className="text-lg font-semibold text-gray-900">Schedule Follow-up</h2>
            <p className="mt-2 text-sm text-gray-600">Please mention the follow-up date.</p>
            <label htmlFor="follow-up-date" className="mt-5 block text-sm font-medium text-gray-700">Follow-up Date</label>
            <div className="relative mt-2">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" aria-hidden="true" />
              <input
                id="follow-up-date"
                type="date"
                value={followUpDate}
                onChange={(event) => {
                  setFollowUpDate(event.target.value)
                  setFollowUpError('')
                }}
                aria-invalid={Boolean(followUpError)}
                aria-describedby={followUpError ? 'follow-up-date-error' : undefined}
                disabled={isSchedulingFollowUp}
                className="w-full rounded-lg border border-[#EFECE5] bg-white py-2.5 pl-10 pr-3 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD] disabled:bg-gray-50"
              />
            </div>
            {followUpError && <p id="follow-up-date-error" role="alert" className="mt-2 text-sm text-red-600">{followUpError}</p>}
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  setFollowUpTarget(null)
                  setFollowUpError('')
                }}
                disabled={isSchedulingFollowUp}
                className="rounded-lg border border-[#EFECE5] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-[#F2EFE8] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSchedulingFollowUp}
                className="rounded-lg bg-[#111827] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSchedulingFollowUp ? 'Confirming…' : 'Confirm'}
              </button>
            </div>
          </form>
        </div>,
        document.body,
      ) : null}

      {deleteTarget ? createPortal(
        <div className={`fixed inset-0 z-[10001] flex items-center justify-center bg-black/30 p-4 ${isDeleting ? '' : 'cursor-pointer'}`} aria-disabled={isDeleting || undefined} onClick={() => !isDeleting && setDeleteTarget(null)}>
          <div className="w-full max-w-[420px] rounded-xl border border-[#EFECE5] bg-white p-6 shadow-2xl cursor-default" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="delete-lead-title">
            <h2 id="delete-lead-title" className="text-lg font-semibold text-gray-900">Are you sure to delete this lead?</h2>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setDeleteTarget(null)} disabled={isDeleting} className="rounded-lg border border-[#EFECE5] bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-[#F2EFE8] disabled:opacity-60">Cancel</button>
              <button type="button" onClick={async () => {
                if (!deleteTarget) return
                setIsDeleting(true)
                try {
                  console.log('Deleting lead with MongoDB _id:', deleteTarget._id, 'custom leadId:', deleteTarget.leadId)
                  await deleteLead(deleteTarget._id)
                  setDeleteTarget(null)
                  setToast('Lead deleted')
                  await loadLeads()
                } catch (error) {
                  console.error('Delete lead error:', error)
                  setToast('Unable to delete lead')
                } finally {
                  setIsDeleting(false)
                }
              }} disabled={isDeleting} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60">Delete</button>
            </div>
          </div>
        </div>,
        document.body,
      ) : null}

      {toast && <Toast message={toast} type={toastType} onClose={() => setToast(null)} />}
      {downloadError && <Toast message={downloadError} type="error" onClose={() => setDownloadError(null)} />}
    </div>
  )
}
