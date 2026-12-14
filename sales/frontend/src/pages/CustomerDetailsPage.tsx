'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import PageTitle from '@/components/PageTitle'
import {
  Activity,
  ArrowLeft,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  Download,
  FileText,
  Mail,
  MapPin,
  Package,
  Pencil,
  Phone,
  Plus,
  Save,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  assignCustomer,
  fetchAssignableEmployees,
  fetchCustomerDetails,
  updateCustomerNotes,
  uploadCustomerDocuments,
  type AssignableEmployee,
  type CustomerApiRecord,
  type CustomerDetailsResponse,
} from '@/lib/customerApi'
import { getStoredAuth } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'

type CustomerDetails = CustomerDetailsResponse['data']
type DetailTab = 'Overview' | 'Activities' | 'Funnels' | 'Quotations' | 'OPF' | 'Notes' | 'Assignment History' | 'Documents'

const TABS: DetailTab[] = ['Overview', 'Activities', 'Funnels', 'Quotations', 'OPF', 'Notes', 'Assignment History', 'Documents']
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001/api'
const FILE_BASE_URL = API_BASE_URL.replace(/\/api\/?$/, '')
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const dateFormatter = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

export default function CustomerDetailsPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [details, setDetails] = useState<CustomerDetails | null>(null)
  const [activeTab, setActiveTab] = useState<DetailTab>('Overview')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [notesDraft, setNotesDraft] = useState('')
  const [isSavingNotes, setIsSavingNotes] = useState(false)
  const [isAssigning, setIsAssigning] = useState(false)
  const [showAssignment, setShowAssignment] = useState(false)
  const [employees, setEmployees] = useState<AssignableEmployee[]>([])
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([])
  const [assignmentError, setAssignmentError] = useState('')
  const [isUploadingDocuments, setIsUploadingDocuments] = useState(false)

  const loadDetails = useCallback(async () => {
    if (!id) {
      setError('Customer ID is missing.')
      setIsLoading(false)
      return
    }
    setIsLoading(true)
    setError('')
    try {
      const response = await fetchCustomerDetails(id)
      setDetails(response.data)
      setNotesDraft(response.data.customer.notes || '')
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load customer details.')
    } finally {
      setIsLoading(false)
    }
  }, [id])

  useEffect(() => {
    void loadDetails()
  }, [loadDetails])

  const customer = details?.customer
  const currentUser = getStoredAuth()?.user
  const canAssign = currentUser?.role === 'admin'
    || ['admin', 'manager'].includes(String(currentUser?.employeeType || '').trim().toLowerCase())
  const canEdit = hasPermission('customers', 'edit')
  const assignedNames = useMemo(
    () => (customer?.assignedEmployees || []).map((employee) => employee.employeeName).filter(Boolean).join(', '),
    [customer?.assignedEmployees],
  )

  const openAssignment = async () => {
    setAssignmentError('')
    try {
      const availableEmployees = await fetchAssignableEmployees()
      setEmployees(availableEmployees)
      setSelectedEmployeeIds((customer?.assignedEmployees || [])
        .map((employee) => employee.employeeId || '')
        .filter(Boolean))
      setShowAssignment(true)
    } catch (loadError) {
      setAssignmentError(loadError instanceof Error ? loadError.message : 'Unable to load employees.')
    }
  }

  const saveAssignment = async () => {
    setIsAssigning(true)
    setAssignmentError('')
    try {
      await assignCustomer(id, selectedEmployeeIds)
      setShowAssignment(false)
      await loadDetails()
    } catch (saveError) {
      setAssignmentError(saveError instanceof Error ? saveError.message : 'Unable to assign this customer.')
    } finally {
      setIsAssigning(false)
    }
  }

  const saveNotes = async () => {
    setIsSavingNotes(true)
    setError('')
    try {
      await updateCustomerNotes(id, notesDraft)
      await loadDetails()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save customer notes.')
    } finally {
      setIsSavingNotes(false)
    }
  }

  const uploadDocuments = async (files: File[]) => {
    setIsUploadingDocuments(true)
    setError('')
    try {
      await uploadCustomerDocuments(id, files)
      await loadDetails()
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to upload customer documents.')
    } finally {
      setIsUploadingDocuments(false)
    }
  }

  if (isLoading) {
    return <div className="space-y-4" aria-label="Loading customer details">
      <div className="h-10 w-48 animate-pulse rounded bg-[#EAE7DF]" />
      <div className="h-36 animate-pulse rounded-xl bg-white" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-28 animate-pulse rounded-xl bg-white" />)}
      </div>
    </div>
  }

  if (!details || !customer) {
    return (
      <section className="rounded-xl border border-red-200 bg-white p-8 text-center">
        <p className="font-semibold text-red-700">{error || 'Customer not found.'}</p>
        <button type="button" onClick={() => navigate('/sales/customers')} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">
          <ArrowLeft className="h-4 w-4" /> Back to Customers
        </button>
      </section>
    )
  }

  const stats = details.statistics
  const statCards: Array<{ label: string; value: string; detail?: string; icon: LucideIcon }> = [
    { label: "Total activities", value: details.permissions.activities ? String(stats.activities) : 'Restricted', icon: Activity },
    { label: "Total funnels", value: details.permissions.funnels ? String(stats.funnels) : 'Restricted', icon: BriefcaseBusiness },
    { label: "Total quotations", value: details.permissions.quotations ? String(stats.quotations) : 'Restricted', icon: FileText },
    { label: "Total opfs", value: details.permissions.opf ? String(stats.opfs) : 'Restricted', icon: Check },
    { label: "Total revenue", value: details.permissions.opf ? currency.format(stats.revenue) : 'Restricted', icon: CircleDollarSign },
    { label: "Revenue margin", value: details.permissions.opf ? `${stats.margin.toFixed(1)}%` : 'Restricted', detail: details.permissions.opf ? currency.format(stats.marginAmount) : undefined, icon: CircleDollarSign },
    { label: "Last contact", value: details.permissions.activities ? formatDate(stats.lastContact) : 'Restricted', icon: Clock3 },
    { label: "Last deal", value: details.permissions.opf ? formatDate(stats.lastDeal) : 'Restricted', icon: CalendarDays },
    { label: "Top product", value: details.permissions.opf ? stats.topProduct || '—' : 'Restricted', icon: Package },
  ]

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => navigate('/sales/customers')} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" /> Back to Customers
        </button>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => document.getElementById('customer-quick-actions')?.scrollIntoView({ behavior: 'smooth', block: 'center' })} className="inline-flex items-center gap-2 rounded-lg border border-[#DED9CD] bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-[#F6F4EF]">
            <Plus className="h-4 w-4" /> Quick Actions
          </button>
          {canEdit && <button type="button" onClick={() => navigate(`/customers/edit/${encodeURIComponent(customer._id)}`)} className="inline-flex items-center gap-2 rounded-lg border border-[#DED9CD] bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-[#F6F4EF]">
            <Pencil className="h-4 w-4" /> Edit Customer
          </button>}
          {canAssign && (
            <button type="button" onClick={() => void openAssignment()} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700">
              <Users className="h-4 w-4" /> Assign Customer
            </button>
          )}
        </div>
      </div>

      <section className="rounded-xl border border-[#E8E4DA] bg-white p-5 shadow-sm md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#F0EEE8] text-slate-700"><BriefcaseBusiness className="h-6 w-6" /></div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <PageTitle>{customer.companyName || customer.customerName || 'Customer'}</PageTitle>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${customer.status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{customer.status || 'Status not recorded'}</span>
              </div>
              <p className="mt-1 text-sm text-slate-500">{customer.customerId || 'No customer code'} <span className="px-1">·</span> {customer.industry || 'Nature of business not recorded'}</p>
            </div>
          </div>
          <div className="rounded-lg bg-[#F8F7F3] px-4 py-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Approval status</p>
            <p className="mt-1 font-semibold text-slate-700">Not tracked for customers</p>
          </div>
        </div>
        <div className="mt-6 grid gap-x-6 gap-y-4 border-t border-[#EEEAE1] pt-5 sm:grid-cols-2 xl:grid-cols-4">
          <Info icon={UserRound} label="Customer name" value={customer.customerName || customer.contacts?.[0]?.name} />
          <Info icon={Mail} label="Email address" value={customer.email || customer.contacts?.[0]?.email} />
          <Info icon={Phone} label="Phone number" value={customer.phone || customer.contacts?.[0]?.phone} />
          <Info icon={Users} label="Account manager" value={assignedNames} />
          <Info icon={UserRound} label="Created by" value={customer.createdBy} />
          <Info icon={CalendarDays} label="Created date" value={formatDate(customer.createdAt)} />
          <Info icon={Users} label="Assigned to" value={assignedNames} />
          <Info icon={CalendarDays} label="Assigned date" value={formatDate(customer.assignmentHistory?.at(-1)?.assignedAt)} />
        </div>
      </section>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <section aria-label="Customer statistics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {statCards.map(({ label, value, detail, icon: Icon }) => (
          <div key={label} className="flex min-h-[104px] items-center gap-3 rounded-xl border border-[#E8E4DA] bg-white px-4 py-4 shadow-sm">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F3F1EB] text-[#555044]"><Icon className="h-5 w-5" /></div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
              <p className="mt-1 truncate text-lg font-bold text-slate-900">{value}</p>
              {detail && <p className="text-xs text-slate-500">Margin amount: {detail}</p>}
            </div>
          </div>
        ))}
      </section>

      <section className="overflow-hidden rounded-xl border border-[#E8E4DA] bg-white shadow-sm">
        <nav className="flex gap-1 overflow-x-auto border-b border-[#EEEAE1] px-2 pt-2" aria-label="Customer detail sections">
          {TABS.map((tab) => (
            <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={`whitespace-nowrap rounded-t-lg px-4 py-3 text-sm font-semibold transition ${activeTab === tab ? 'border-b-2 border-slate-900 text-slate-900' : 'text-slate-500 hover:bg-[#F8F7F3] hover:text-slate-800'}`} aria-current={activeTab === tab ? 'page' : undefined}>
              {tab === 'Assignment History' ? 'Assignment history' : tab}
            </button>
          ))}
        </nav>
        <div className="p-4 md:p-6">
          {activeTab === 'Overview' && (
            <Overview
              details={details}
              customer={customer}
              assignedNames={assignedNames}
              onTabChange={setActiveTab}
              onQuickAction={(path) => navigate(path)}
              canAssign={canAssign}
              canEdit={canEdit}
              onAssign={() => void openAssignment()}
              onEdit={() => navigate(`/customers/edit/${encodeURIComponent(customer._id)}`)}
            />
          )}
          {activeTab === 'Activities' && <ActivityList details={details} />}
          {activeTab === 'Funnels' && <LeadList title="Funnels" rows={details.funnels} allowed={details.permissions.funnels} emptyText="No funnel records are linked to this customer." />}
          {activeTab === 'Quotations' && <QuotationList details={details} />}
          {activeTab === 'OPF' && <OPFList details={details} />}
          {activeTab === 'Notes' && (
            <div className="mx-auto max-w-3xl space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div><h2 className="text-lg font-semibold text-slate-900">Customer notes</h2><p className="text-sm text-slate-500">This customer record stores one editable notes field.</p></div>
                {canEdit && <button type="button" onClick={() => void saveNotes()} disabled={isSavingNotes || notesDraft === (customer.notes || '')} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"><Save className="h-4 w-4" />{isSavingNotes ? 'Saving…' : 'Save Notes'}</button>}
              </div>
              <textarea value={notesDraft} onChange={(event) => setNotesDraft(event.target.value)} rows={5} aria-label="Customer notes" readOnly={!canEdit} className="w-full rounded-lg border border-[#DED9CD] p-3 text-sm text-slate-800 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 read-only:bg-slate-50" placeholder="No customer notes recorded." />
              {!canEdit && <p className="text-xs text-slate-500">You have view-only access to customer notes.</p>}
              <div className="space-y-3">
                {details.notes.filter((note) => note.source !== 'customer').map((note, index) => (
                  <article key={`${note.source}-${note.createdAt}-${index}`} className="rounded-lg border border-[#E8E4DA] bg-[#FBFAF7] p-4">
                    <p className="whitespace-pre-wrap text-sm text-slate-700">{note.message}</p>
                    <p className="mt-2 text-xs text-slate-500">{note.createdBy || '—'} · {formatDate(note.createdAt)} · {note.source}</p>
                  </article>
                ))}
                {!details.notes.length && !notesDraft && <EmptyState text="No notes are recorded for this customer." />}
              </div>
            </div>
          )}
          {activeTab === 'Assignment History' && <AssignmentHistory customer={customer} />}
          {activeTab === 'Documents' && <Documents customer={customer} canUpload={canEdit} isUploading={isUploadingDocuments} onUpload={uploadDocuments} />}
        </div>
      </section>

      {showAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !isAssigning) setShowAssignment(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="assign-customer-title" className="w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div><h2 id="assign-customer-title" className="text-lg font-bold text-slate-900">Assign customer</h2><p className="mt-1 text-sm text-slate-500">{customer.companyName}</p></div>
              <button type="button" onClick={() => setShowAssignment(false)} disabled={isAssigning} aria-label="Close assignment dialog" className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            {assignmentError && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{assignmentError}</p>}
            <label htmlFor="assigned-employees" className="mt-5 block text-sm font-semibold text-slate-700">Assigned employees</label>
            <select id="assigned-employees" multiple value={selectedEmployeeIds} onChange={(event) => setSelectedEmployeeIds(Array.from(event.target.selectedOptions, (option) => option.value))} className="mt-2 min-h-44 w-full rounded-lg border border-[#DED9CD] bg-white p-2 text-sm">
              {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}{employee.email ? ` · ${employee.email}` : ''}</option>)}
            </select>
            <p className="mt-2 text-xs text-slate-500">Use Ctrl or Command to select multiple employees. Save with no selection to unassign.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAssignment(false)} disabled={isAssigning} className="rounded-lg border border-[#DED9CD] px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
              <button type="button" onClick={() => void saveAssignment()} disabled={isAssigning} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{isAssigning ? 'Saving…' : 'Save Assignment'}</button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

function Info({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value?: string | null }) {
  return <div className="flex min-w-0 items-start gap-2.5"><Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-0.5 truncate text-sm font-medium text-slate-800">{value || '—'}</p></div></div>
}

function Overview({ details, customer, assignedNames, onTabChange, onQuickAction, canAssign, canEdit, onAssign, onEdit }: {
  details: CustomerDetails
  customer: CustomerApiRecord
  assignedNames: string
  onTabChange: (tab: DetailTab) => void
  onQuickAction: (path: string) => void
  canAssign: boolean
  canEdit: boolean
  onAssign: () => void
  onEdit: () => void
}) {
  const history = customer.assignmentHistory || []
  const stages = [
    { label: 'Activities', count: details.permissions.activities ? String(details.statistics.activities) : 'Restricted', value: details.permissions.activities ? details.statistics.activities : null },
    { label: 'Funnels', count: details.permissions.funnels ? String(details.statistics.funnels) : 'Restricted', value: details.permissions.funnels ? details.statistics.funnels : null },
    { label: 'Quotations', count: details.permissions.quotations ? String(details.statistics.quotations) : 'Restricted', value: details.permissions.quotations ? details.statistics.quotations : null },
    { label: 'OPF', count: details.permissions.opf ? String(details.statistics.opfs) : 'Restricted', value: details.permissions.opf ? details.statistics.opfs : null },
  ]
  const maxCount = Math.max(...stages.flatMap((stage) => stage.value === null ? [] : [stage.value]), 1)

  return (
    <div className="space-y-5">
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Assignment history" action={<button type="button" onClick={() => onTabChange('Assignment History')} className="text-xs font-semibold text-blue-700 hover:underline">View all</button>}>
          <div className="space-y-2 text-sm">
            <p className="text-slate-700"><span className="font-semibold">Customer Assigned:</span> {assignedNames || 'No employees assigned'}</p>
            <p className="text-slate-700"><span className="font-semibold">Assigned To:</span> {history.at(-1)?.assignedEmployees?.map((employee) => employee.employeeName).filter(Boolean).join(', ') || assignedNames || '—'}</p>
            <p className="text-slate-700"><span className="font-semibold">Assigned By:</span> {history.at(-1)?.assignedBy || 'No assignment event recorded'}</p>
            <p className="text-slate-700"><span className="font-semibold">Assignment Date:</span> {formatDate(history.at(-1)?.assignedAt)}</p>
            <p className="border-t border-[#F0EDE6] pt-2 text-xs text-slate-500"><span className="font-semibold">Customer Profile Created:</span> {customer.createdBy || '—'} · {formatDate(customer.createdAt)}</p>
          </div>
        </Panel>
        <Panel title="Recent activity" action={<button type="button" onClick={() => onTabChange('Activities')} className="text-xs font-semibold text-blue-700 hover:underline">View all</button>}>
          {details.permissions.activities ? details.activities.slice(0, 3).map((activity) => (
            <div key={activity._id} className="flex justify-between gap-3 border-b border-[#F0EDE6] py-2 last:border-0">
              <div className="min-w-0"><p className="truncate text-sm font-medium text-slate-800">{activity.activityType || 'Activity'}</p><p className="truncate text-xs text-slate-500">{activity.customerRemarks || activity.customerRequirements || activity.response || '—'}</p></div>
              <span className="shrink-0 text-xs text-slate-500">{formatDate(activity.activityDate)}</span>
            </div>
          )) : <EmptyState text="You do not have permission to view activities." /> }
          {details.permissions.activities && !details.activities.length && <EmptyState text="No recent activity." />}
        </Panel>
        <div id="customer-quick-actions">
          <Panel title="Quick actions">
            <div className="grid grid-cols-2 gap-2">
              {hasPermission('activities', 'create') && <QuickAction label="Add new activity" icon={Plus} onClick={() => onQuickAction('/sales/activities/new')} />}
              {hasPermission('funnels', 'create') && <QuickAction label="Create new funnel" icon={BriefcaseBusiness} onClick={() => onQuickAction('/sales/funnels/new')} />}
              {hasPermission('quotations', 'create') && <QuickAction label="Create new quotation" icon={FileText} onClick={() => onQuickAction('/sales/quotations')} />}
              {hasPermission('opf', 'create') && <QuickAction label="Create new OPF" icon={CircleDollarSign} onClick={() => onQuickAction('/sales/opf/new')} />}
              {canAssign && <QuickAction label="Assign customer" icon={Users} onClick={onAssign} />}
              {canEdit && <QuickAction label="Edit customer" icon={Pencil} onClick={onEdit} />}
            </div>
          </Panel>
        </div>
      </div>

      <Panel title="Sales progress" subtitle="Customer-related record counts by sales stage">
        <div className="grid gap-3 sm:grid-cols-4">
          {stages.map((stage, index) => (
            <div key={stage.label} className="relative rounded-lg bg-[#F8F7F3] p-4">
              {index < stages.length - 1 && <ChevronRight className="absolute -right-3 top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 text-slate-400 sm:block" />}
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{stage.label}</p>
              <p className={`mt-2 font-bold text-slate-900 ${stage.value === null ? 'text-sm' : 'text-2xl'}`}>{stage.count}</p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#E5E1D8]"><div className="h-full rounded-full bg-[#77715F]" style={{ width: `${stage.value ? Math.max(8, (stage.value / maxCount) * 100) : 0}%` }} /></div>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Top products by deals" action={<button type="button" onClick={() => onTabChange('OPF')} className="text-xs font-semibold text-blue-700 hover:underline">View All Products</button>}>
          {!details.permissions.opf ? <EmptyState text="You do not have permission to view customer deals." /> : details.topProducts.length ? <div className="space-y-3">{details.topProducts.map((item) => <div key={item.product} className="flex items-center justify-between gap-3 text-sm"><span className="truncate font-medium text-slate-800">{item.product}</span><span className="rounded-full bg-[#F0EEE8] px-2.5 py-1 text-xs font-semibold text-slate-700">{item.deals} {item.deals === 1 ? 'deal' : 'deals'}</span></div>)}</div> : <EmptyState text="No closed-deal products are recorded for this customer." />}
        </Panel>
        <Panel title="Customer information">
          <div className="grid gap-4 sm:grid-cols-2">
            <Info icon={CalendarDays} label="Customer since" value={formatDate(customer.createdAt)} />
            <Info icon={Mail} label="Customer email ID" value={customer.email || customer.contacts?.[0]?.email} />
            <Info icon={Phone} label="Phone number" value={customer.phone || customer.contacts?.[0]?.phone} />
            <Info icon={Check} label="Deal conversion" value={details.permissions.funnels ? `${details.statistics.closedDeals} / ${details.statistics.funnels} closed (${details.statistics.dealConversion.toFixed(1)}%)` : 'Restricted'} />
            <Info icon={BriefcaseBusiness} label="Company" value={customer.companyName} />
            <Info icon={FileText} label="Nature of business" value={customer.industry} />
            <Info icon={FileText} label="Account type" value={customer.accountType} />
            <Info icon={MapPin} label="GST number" value={customer.gstNumber} />
          </div>
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <AddressCard title="Communication address" address={customer.billToAddress} email={customer.email} />
        <AddressCard title="Shipping address" address={customer.shipToSameAsBilling ? customer.billToAddress : customer.shipToAddress} email={customer.email} />
      </div>
    </div>
  )
}

function ActivityList({ details }: { details: CustomerDetails }) {
  if (!details.permissions.activities) return <EmptyState text="You do not have permission to view activities." />
  if (!details.activities.length) return <EmptyState text="No activities are associated with this customer." />
  return <div className="space-y-3">{details.activities.map((activity) => <article key={activity._id} className="rounded-lg border border-[#E8E4DA] p-4">
    <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold text-slate-900">{activity.activityType || 'Activity'} <span className="font-normal text-slate-500">{activity.activityId ? `· ${activity.activityId}` : ''}</span></h3><span className="text-sm text-slate-500">{formatDate(activity.activityDate || null)}</span></div>
    <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{activity.customerRemarks || activity.customerRequirements || activity.response || 'No description provided.'}</p>
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500"><span>Assigned: {activity.assignedUser || '—'}</span><span>Status: {activity.status || '—'}</span><span>Contact: {activity.contactPerson || '—'}</span></div>
  </article>)}</div>
}

function LeadList({ title, rows, allowed, emptyText }: { title: string; rows: CustomerDetails['funnels']; allowed: boolean; emptyText: string }) {
  if (!allowed) return <EmptyState text="You do not have permission to view funnels." />
  if (!rows.length) return <EmptyState text={emptyText} />
  return <RecordTable title={title} headers={['Lead / funnel', 'Customer', 'Stage', 'Assigned to', 'Date']} rows={rows.map((row) => [row.leadId || row._id, row.companyName || '—', row.quotationDetails?.stage || row.leadStatus || '—', row.assignedTo || '—', formatDate(row.createdDate)])} />
}

function QuotationList({ details }: { details: CustomerDetails }) {
  if (!details.permissions.quotations) return <EmptyState text="You do not have permission to view quotations." />
  if (!details.quotations.length) return <EmptyState text="No quotations are associated with this customer." />
  return <RecordTable title="Quotations" headers={['Quotation number', 'Date', 'Amount', 'Status']} rows={details.quotations.map((quote) => [quote.quotationId || '—', formatDate(quote.createdDate), currency.format(Number(quote.quotationDetails?.revenue ?? quote.quotationDetails?.value ?? 0)), quote.quotationDetails?.stage || quote.leadStatus || '—'])} />
}

function OPFList({ details }: { details: CustomerDetails }) {
  if (!details.permissions.opf) return <EmptyState text="You do not have permission to view OPFs." />
  if (!details.opfs.length) return <EmptyState text="No OPFs are associated with this customer." />
  return <RecordTable title="Order processing forms" headers={['OPF number', 'Quotation', 'Date', 'Amount', 'Status']} rows={details.opfs.map((opf) => [opf.opfNo || '—', opf.quotationNumber || '—', formatDate(opf.createdDate || opf.createdAt), currency.format(opf.revenue ?? (Number(opf.quantity || 0) * Number(opf.unitPrice || 0) + Number(opf.serviceCost || 0) + Number(opf.freightCost || 0))), opf.approvalStatus || '—'])} />
}

function AssignmentHistory({ customer }: { customer: CustomerApiRecord }) {
  const history = [...(customer.assignmentHistory || [])].reverse()
  if (!history.length) return <EmptyState text="No assignment history was stored for this customer before assignment tracking became available." />
  return <RecordTable title="Assignment history" headers={['Previous assigned employee(s)', 'Newly assigned employee(s)', 'Assigned by', 'Assignment date']} rows={history.map((entry) => [
    (entry.previousEmployees || []).map((employee) => employee.employeeName).filter(Boolean).join(', ') || 'Unassigned',
    (entry.assignedEmployees || []).map((employee) => employee.employeeName).filter(Boolean).join(', ') || 'Unassigned',
    entry.assignedBy || '—',
    formatDate(entry.assignedAt),
  ])} />
}

function Documents({ customer, canUpload, isUploading, onUpload }: { customer: CustomerApiRecord; canUpload: boolean; isUploading: boolean; onUpload: (files: File[]) => Promise<void> }) {
  const documents = customer.documents || []
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-semibold text-slate-900">Customer documents</h2><p className="text-sm text-slate-500">{documents.length} document{documents.length === 1 ? '' : 's'}</p></div>
      {canUpload && <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white ${isUploading ? 'opacity-50' : 'hover:bg-slate-700'}`}>
        <Plus className="h-4 w-4" />{isUploading ? 'Uploading…' : 'Upload Documents'}
        <input type="file" multiple disabled={isUploading} className="sr-only" onChange={(event) => { const files = Array.from(event.target.files || []); if (files.length) void onUpload(files); event.target.value = '' }} />
      </label>}
    </div>
    {!documents.length ? <EmptyState text="No documents have been uploaded for this customer." /> : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{documents.map((document, index) => (
      <article key={`${document.filePath}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border border-[#E8E4DA] p-4">
        <div className="flex min-w-0 items-center gap-3"><FileText className="h-5 w-5 shrink-0 text-slate-500" /><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-800">{document.fileName || 'Customer document'}</p><p className="text-xs text-slate-500">{document.documentType || 'Document'} · {formatDate(document.uploadDate)}</p></div></div>
        {document.filePath && <a href={`${FILE_BASE_URL}${document.filePath}`} target="_blank" rel="noreferrer" download={document.fileName || undefined} aria-label={`Download ${document.fileName || 'document'}`} className="rounded p-2 text-slate-600 hover:bg-[#F3F1EB]"><Download className="h-4 w-4" /></a>}
      </article>
    ))}</div>}
  </div>
}

function AddressCard({ title, address, email }: { title: string; address?: CustomerApiRecord['billToAddress']; email?: string }) {
  const fields = [address?.addressLine1, address?.area, address?.city, address?.state, address?.country, address?.pincode].filter(Boolean)
  return <Panel title={title}>
    {fields.length ? <p className="text-sm leading-6 text-slate-700">{fields.join(', ')}</p> : <p className="text-sm text-slate-500">Address not recorded.</p>}
    {email && <p className="mt-3 flex items-center gap-2 text-sm text-slate-600"><Mail className="h-4 w-4" />{email}</p>}
  </Panel>
}

function RecordTable({ title, headers, rows }: { title: string; headers: string[]; rows: string[][] }) {
  return <div>
    <h2 className="mb-4 text-lg font-semibold text-slate-900">{title}</h2>
    <div className="overflow-x-auto rounded-lg border border-[#E8E4DA]">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-[#F5F3EE] text-xs uppercase tracking-wide text-slate-500"><tr>{headers.map((header) => <th key={header} className="px-4 py-3 font-semibold">{header}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={`${row[0]}-${index}`} className="border-t border-[#EEEAE1] text-slate-700">{row.map((cell, cellIndex) => <td key={`${cellIndex}-${cell}`} className="px-4 py-3">{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  </div>
}

function Panel({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <section className="rounded-xl border border-[#E8E4DA] bg-white p-4">
    <div className="mb-3 flex items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900">{title}</h2>{subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}</div>{action}</div>
    {children}
  </section>
}

function QuickAction({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="flex min-h-11 items-center gap-2 rounded-lg border border-[#E8E4DA] px-2.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-[#F8F7F3]"><Icon className="h-4 w-4 shrink-0 text-slate-500" />{label}</button>
}

function EmptyState({ text }: { text: string }) {
  return <div className="rounded-lg bg-[#F8F7F3] px-4 py-7 text-center text-sm text-slate-500">{text}</div>
}

function formatDate(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : dateFormatter.format(date)
}
