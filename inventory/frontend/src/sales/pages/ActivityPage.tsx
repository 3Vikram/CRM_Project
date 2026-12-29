import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BarChart3, Download, Plus, Search, X } from 'lucide-react';
import { Toast } from '@/sales/components/toast';
import { deleteActivity, fetchActivities, fetchActivityById, type ActivityRecord } from '@/sales/lib/activityApi';
import { PermissionGate } from '@/sales/components/PermissionGate';
import { ActionMenu } from '@/sales/components/ActionMenu'
import { fetchCustomers } from '@/sales/lib/customerApi';
import { downloadExcelReport } from '@/lib/downloadExcelReport';
import { toExcelDate } from '@/sales/lib/excelFormat';
import { fetchEmployees, type EmployeeRecord } from '@/sales/lib/employeeApi';
import { PageFilters, PageFiltersToggle, type PageFilterField, type PageFilterValues } from '@/sales/components/PageFilters';
import { getStoredAuth } from '@/sales/lib/auth';

const DATE_FORMATTER = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
const getDateFilterValue = (value?: string) => value?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || '';
const activityStatusOptions = [
  'Open',
  'Follow-Up Today',
  'Overdue',
  'Upcoming / Scheduled',
  'Follow-Up Required',
  'Awaiting Client',
  'Rescheduled / No-Show',
  'Completed',
  'Cancelled',
];
const getStatusBadgeClass = (status: string) => {
  if (status.startsWith('Overdue - ') || status === 'Overdue') return 'bg-red-100 text-red-800';
  if (status === 'Follow-Up Today' || status === 'Follow-Up Required') return 'bg-orange-100 text-orange-800';
  if (status === 'Awaiting Client') return 'bg-purple-100 text-purple-800';
  if (status === 'Rescheduled / No-Show') return 'bg-yellow-100 text-yellow-900';
  if (status === 'Completed') return 'bg-green-100 text-green-800';
  if (status === 'Cancelled') return 'bg-gray-200 text-gray-700';
  return 'bg-blue-100 text-blue-800';
};

export default function ActivityPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const searchParam = searchParams.get('search') || '';
  const selectedRecordId = searchParams.get('recordId');
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRows, setTotalRows] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState<ActivityRecord | null>(null);
  const [activityPendingDeletion, setActivityPendingDeletion] = useState<ActivityRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [filters, setFilters] = useState<PageFilterValues>({});
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error' | 'info'>('info');
  const [customerOptions, setCustomerOptions] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const selectedEmployee = employees.find((employee) =>
    (employee.employeeName || employee.fullName) === filters.createdBy,
  );
  const selectedEmployeeName = selectedEmployee?.employeeName || selectedEmployee?.fullName || '';

  useEffect(() => {
    setSearchQuery(searchParam);
  }, [searchParam]);

  useEffect(() => {
    if (!selectedRecordId) return;
    let cancelled = false;
    void fetchActivityById(selectedRecordId)
      .then((response) => {
        const activity = response?.data?.data || response?.data;
        if (!cancelled && activity?._id) setSelectedActivity(activity as ActivityRecord);
      })
      .catch((error) => {
        if (!cancelled) console.error('Unable to load activity details:', error);
      });
    return () => { cancelled = true; };
  }, [selectedRecordId]);

  const loadActivities = useCallback(async () => {
    setLoading(true);
    try {
      const requestFilters = {
        createdBy: selectedEmployeeName || filters.createdBy || '',
        createdById: selectedEmployee?._id || '',
        customerName: filters.customerName || '',
        status: filters.status || '',
        search: searchQuery.trim(),
        sortBy: 'createdAt',
        sortOrder: 'desc',
      } as const;
      if (filters.followUpDate) {
        const allActivities: ActivityRecord[] = [];
        let currentPage = 1;
        let lastPage = 1;
        do {
          const response = await fetchActivities({ ...requestFilters, page: currentPage, limit: 500 });
          allActivities.push(...(response.data || []));
          lastPage = response.pagination?.totalPages || 1;
          currentPage += 1;
        } while (currentPage <= lastPage);

        const matchingActivities = allActivities.filter((activity) => getDateFilterValue(activity.followUpDate) === filters.followUpDate);
        setTotalRows(matchingActivities.length);
        setTotalPages(Math.max(1, Math.ceil(matchingActivities.length / limit)));
        setActivities(matchingActivities.slice((page - 1) * limit, page * limit));
      } else {
        const response = await fetchActivities({
          ...requestFilters,
          page,
          limit,
          followUpPreset: '',
        });
        setActivities(response.data || []);
        setTotalPages(response.pagination?.totalPages || 1);
        setTotalRows(response.pagination?.total || 0);
      }
    } catch {
      setActivities([]);
      setTotalPages(1);
      setTotalRows(0);
    } finally {
      setLoading(false);
    }
  }, [page, limit, filters, selectedEmployee, selectedEmployeeName, searchQuery]);

  useEffect(() => {
    const loadEmployees = async () => {
      try {
        const response = await fetchEmployees({ limit: 500 });
        setEmployees(response.data || []);
      } catch {
        setEmployees([]);
      }
    };

    const loadCustomers = async () => {
      try {
        const response = await fetchCustomers({ limit: 500 });
        const names = (response.data || [])
          .map((item) => item.companyName || item.customerName || '')
          .filter(Boolean);
        setCustomerOptions(Array.from(new Set(names)).sort());
      } catch {
        setCustomerOptions([]);
      }
    };

    void loadCustomers();
    void loadEmployees();
  }, []);

  useEffect(() => {
    void loadActivities();
  }, [loadActivities]);

  useEffect(() => {
    const navigationState = location.state as {
      message?: string;
      refresh?: boolean;
      toastType?: 'success' | 'error' | 'info';
    } | null;
    const flashMessage = navigationState?.message;
    if (flashMessage) {
      setToast(flashMessage);
      setToastType(navigationState?.toastType || 'info');
    }
    if (navigationState?.refresh) {
      void loadActivities();
    }
  }, [location.state, loadActivities]);

  const createdByOptions = useMemo(() => Array.from(new Set([
    ...employees.map((employee) => employee.employeeName || employee.fullName || '').filter(Boolean),
    ...activities.map((activity) => activity.createdBy || '').filter(Boolean),
    ...(filters.createdBy ? [filters.createdBy] : []),
  ])).sort((a, b) => a.localeCompare(b)), [activities, employees, filters.createdBy]);

  const filterFields: PageFilterField[] = [
    { key: 'createdBy', label: 'Created By', type: 'select', options: createdByOptions },
    { key: 'customerName', label: 'Customer Name', type: 'select', options: customerOptions },
    { key: 'followUpDate', label: 'Follow-up Date', type: 'date' },
    { key: 'status', label: 'Activity Status', type: 'select', options: activityStatusOptions },
  ];

  const handleSearch = useCallback(() => {
    setPage(1);
    void loadActivities();
  }, [loadActivities]);

  const handleDownloadReport = useCallback(async () => {
    const headers = [
      'Activity ID',
      'Created By',
      'Assigned To',
      'Company',
      'Activity Type',
      'Activity Date',
      'Follow-up Date',
      'Product',
      'Requirements',
      'Remarks',
      'Contact Person',
      'Contact Mail',
      'Contact Mobile',
      'Activity Status',
    ];

    const rows = activities.map((activity) => [
      activity.activityId || activity._id || '',
      activity.createdBy || '',
      activity.assignedUser || 'Unassigned',
      activity.company || activity.customerName || '',
      activity.activityType || '',
      toExcelDate(activity.activityDate),
      toExcelDate(activity.followUpDate),
      activity.product || '',
      activity.customerRequirements || '',
      activity.customerRemarks || '',
      activity.contactPerson || '',
      activity.email || '',
      activity.mobileNo ? String(activity.mobileNo) : '',
      activity.effectiveStatus || activity.status || 'Open',
    ]);

    try {
      await downloadExcelReport({
        fileName: 'activity-report.xlsx',
        sheetName: 'Activities',
        headers,
        rows,
        textColumns: [0, 5, 6, 12],
        centerColumns: [0, 4, 5, 6, 13],
        leftColumns: [1, 2, 3, 7, 8, 9, 10, 11, 12],
        wrapColumns: [3, 7, 8, 9, 10, 11],
        wideColumns: [3, 8, 9, 11],
        columnWidths: [18, 24, 24, 32, 16, 14, 14, 28, 40, 40, 24, 32, 18, 16],
      });
      setToast('Activity report downloaded');
      setToastType('info');
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to download activity report');
      setToastType('error');
    }
  }, [activities]);

  const handleDelete = useCallback(async () => {
    if (!activityPendingDeletion) return;

    setDeleting(true);
    try {
      await deleteActivity(activityPendingDeletion._id);
      setActivityPendingDeletion(null);
      setToast('Activity deleted successfully');
      setToastType('info');
      await loadActivities();
    } catch {
      setToast('Unable to delete activity');
      setToastType('error');
    } finally {
      setDeleting(false);
    }
  }, [activityPendingDeletion, loadActivities]);

  const summaryText = useMemo(() => {
    const start = (page - 1) * limit + 1;
    return `Showing ${start} to ${Math.min(page * limit, totalRows)} of ${totalRows} entries`;
  }, [page, limit, totalRows]);

  const tableCellClass = 'px-4 py-3 border-r border-[#D1D5DB]';

  return (
    <div className="space-y-6" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="crm-page-heading">Activity Dashboard</h1>
          {/* <p className="text-sm text-gray-600">Search, filter, review, and export activity records across the CRM.</p> */}
        </div>
        <div className="flex w-full flex-wrap items-center justify-end gap-2 xl:w-auto">
          <label className="relative w-full sm:w-56">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input type="search" value={searchQuery} onChange={(event) => { setSearchQuery(event.target.value); setPage(1); }} placeholder="Search activities" className="w-full rounded-lg border border-[#EFECE5] bg-white py-2 pl-9 pr-3 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]" />
          </label>
          <button
            type="button"
            onClick={() => navigate('/sales/activities/analytics')}
            className="flex items-center gap-2 rounded-lg border border-[#E8EAF0] bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
          >
            <BarChart3 className="h-4 w-4 text-blue-600" /> Analytics
          </button>
          <PageFiltersToggle isOpen={isFilterPanelOpen} onClick={() => setIsFilterPanelOpen((open) => !open)} />
          <button type="button" onClick={handleDownloadReport} className="flex items-center gap-2 rounded-lg border border-[#EFECE5] bg-[#F2EFE8] px-4 py-2 text-sm font-medium text-gray-700">
            <Download className="h-4 w-4" /> Download Report
          </button>
          <PermissionGate moduleName="activities" action="create">
            <button type="button" onClick={() => navigate('/sales/activities/new')} className="flex items-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E293B]">
              <Plus className="h-4 w-4" /> Add New
            </button>
          </PermissionGate>
        </div>
      </div>

      <PageFilters
        fields={filterFields}
        values={filters}
        isOpen={isFilterPanelOpen}
        onApply={(nextFilters) => { setFilters(nextFilters); setPage(1) }}
        onClear={() => { setFilters({}); setPage(1) }}
        onClose={() => setIsFilterPanelOpen(false)}
      />

      <div className="rounded-lg border border-[#EFECE5] bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-[#EFECE5] text-sm">
            <thead className="bg-[#F8F7F3] text-left text-xs font-semibold tracking-wider text-gray-600">
              <tr>
                <th className={tableCellClass}>ACTIVITY ID</th>
                <th className={tableCellClass}>CREATED BY</th>
                <th className={tableCellClass}>ASSIGNED TO</th>
                <th className={tableCellClass}>COMPANY</th>
                <th className={tableCellClass}>ACTIVITY TYPE</th>
                <th className={tableCellClass}>ACTIVITY DATE</th>
                {/* <th className={tableCellClass}>Activity Time</th> */}
                <th className={tableCellClass}>FOLLOW-UP DATE</th>
                {/* <th className={tableCellClass}>Follow-up Time</th> */}
                <th className={tableCellClass}>PRODUCT</th>
                <th className={tableCellClass}>REQUIREMENTS</th>
                <th className={tableCellClass}>REMARKS</th>
                <th className={tableCellClass}>CONTACT PERSON</th>
                <th className={tableCellClass}>CONTACT MAIL</th>
                <th className={tableCellClass}>CONTACT MOBILE</th>
                <th className={tableCellClass}>ACTIVITY STATUS</th>
                <th className="px-4 py-3">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] bg-white text-gray-700">
              {loading ? (
                Array.from({ length: 5 }).map((_, index) => (
                  <tr key={`skeleton-${index}`}>
                    <td colSpan={15} className="px-4 py-6">
                      <div className="h-4 animate-pulse rounded bg-[#EFECE5]" />
                    </td>
                  </tr>
                ))
              ) : activities.length === 0 ? (
                <tr>
                  <td colSpan={15} className="px-4 py-10 text-center text-sm text-gray-500">No activities found</td>
                </tr>
              ) : (
                activities.map((activity) => (
                  <tr key={activity._id} className="align-top">
                    <td className={tableCellClass}>{activity.activityId || activity._id}</td>
                    <td className={tableCellClass}>{activity.createdBy || 'Unknown'}</td>
                    <td className={tableCellClass}>{activity.assignedUser || 'Unassigned'}</td>
                    <td className={tableCellClass}>{activity.company || activity.customerName || '-'}</td>
                    <td className={tableCellClass}>{activity.activityType || '-'}</td>
                    <td className={tableCellClass}>{activity.activityDate || '-'}</td>
                    <td className={tableCellClass}>{activity.followUpDate || '-'}</td>
                    <td className={tableCellClass}>{activity.product || '-'}</td>
                    <td className={`${tableCellClass} max-w-[200px]`}>{activity.customerRequirements || '-'}</td>
                    <td className={`${tableCellClass} max-w-[200px]`}>{activity.customerRemarks || '-'}</td>
                    <td className={tableCellClass}>{activity.contactPerson || '-'}</td>
                    <td className={tableCellClass}>{activity.email || '-'}</td>
                    <td className={tableCellClass}>{activity.mobileNo || '-'}</td>
                    <td className={tableCellClass}><span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${getStatusBadgeClass(activity.effectiveStatus || activity.status || 'Open')}`}>{activity.effectiveStatus || activity.status || 'Open'}</span></td>
                    <td className={tableCellClass}>
                      <ActionMenu moduleName="activities" onView={() => setSelectedActivity(activity)} onEdit={activity.status === 'Completed' && getStoredAuth()?.user.role !== 'admin' ? undefined : () => navigate(`/sales/activities/edit/${activity._id}`)} onDelete={() => setActivityPendingDeletion(activity)} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE5] bg-[#FAF8F2] px-4 py-3 text-sm text-gray-600">
          <div>{summaryText}</div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1} className="rounded border border-[#EFECE5] px-3 py-1.5 disabled:opacity-50">Previous</button>
            <span className="font-medium text-gray-700">Page {page} of {totalPages}</span>
            <button type="button" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page >= totalPages} className="rounded border border-[#EFECE5] px-3 py-1.5 disabled:opacity-50">Next</button>
            <select value={limit} onChange={(event) => { setLimit(Number(event.target.value)); setPage(1); }} className="rounded border border-[#EFECE5] px-2 py-1.5 text-sm">
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>
      </div>

      {selectedActivity && (
        <div className="fixed inset-0 z-40 bg-black/30 cursor-pointer" onClick={() => setSelectedActivity(null)}>
          <div className="fixed right-0 top-[calc(4rem+20px)] z-50 h-[calc(100vh-4rem-20px)] w-full max-w-[520px] overflow-y-auto border-l border-[#EFECE5] bg-white shadow-2xl cursor-default" onClick={(event) => event.stopPropagation()}>
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#EFECE5] bg-white px-4 py-3">
              <button type="button" onClick={() => setSelectedActivity(null)} className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-medium text-gray-700 transition hover:bg-[#F2EFE8]">
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              <h3 className="text-base font-bold text-gray-900">Activity Details</h3>
              <button type="button" onClick={() => setSelectedActivity(null)} className="rounded-lg p-2 text-gray-500 hover:bg-[#F2EFE8] hover:text-gray-800" aria-label="Close details drawer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-sm text-gray-700">
              <div className="rounded-lg border border-[#EFECE5] bg-[#FAF8F2] p-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">Customer</div>
                <div className="mt-1 text-base font-semibold text-gray-900">{selectedActivity.company || selectedActivity.customerName || 'N/A'}</div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <DetailCard label="Contact Person" value={selectedActivity.contactPerson || 'N/A'} />
                <DetailCard label="Designation" value={selectedActivity.designation || 'N/A'} />
                <DetailCard label="Email" value={selectedActivity.email || 'N/A'} />
                <DetailCard label="Mobile" value={selectedActivity.mobileNo || 'N/A'} />
                <DetailCard label="Location" value={selectedActivity.location || 'N/A'} />
                <DetailCard label="Activity Type" value={selectedActivity.activityType || 'N/A'} />
                <DetailCard label="Activity Date" value={selectedActivity.activityDate || 'N/A'} />
                <DetailCard label="Follow-up Date" value={selectedActivity.followUpDate || 'N/A'} />
                <DetailCard label="Response" value={selectedActivity.response || 'N/A'} />
                <DetailCard label="Product" value={selectedActivity.product || 'N/A'} />
                <DetailCard label="Source of Lead" value={selectedActivity.sourceOfLead || 'N/A'} />
                <DetailCard label="Assigned User" value={selectedActivity.assignedUser || 'N/A'} />
                <DetailCard label="Created By" value={selectedActivity.createdBy || 'N/A'} />
                <DetailCard label="Created Date" value={selectedActivity.createdAt ? DATE_FORMATTER.format(new Date(selectedActivity.createdAt)) : 'N/A'} />
              </div>

              <div className="rounded-lg border border-[#EFECE5] p-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">Customer Requirements</div>
                <div className="mt-2 text-gray-900">{selectedActivity.customerRequirements || 'N/A'}</div>
              </div>
              <div className="rounded-lg border border-[#EFECE5] p-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">Remarks</div>
                <div className="mt-2 text-gray-900">{selectedActivity.customerRemarks || 'N/A'}</div>
              </div>
              <div className="rounded-lg border border-[#EFECE5] p-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">Timeline</div>
                <div className="mt-2 text-gray-900">No timeline captured for this activity.</div>
              </div>
              <div className="rounded-lg border border-[#EFECE5] p-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">Notes</div>
                <div className="mt-2 text-gray-900">No notes captured for this activity.</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activityPendingDeletion && (
        <div className={`fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 ${deleting ? '' : 'cursor-pointer'}`} aria-disabled={deleting || undefined} onClick={() => !deleting && setActivityPendingDeletion(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="delete-activity-title" className="w-full max-w-md rounded-lg bg-white shadow-2xl cursor-default" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#EFECE5] px-5 py-4">
              <h2 id="delete-activity-title" className="text-lg font-bold text-gray-900">Delete Activity</h2>
              <button type="button" onClick={() => setActivityPendingDeletion(null)} disabled={deleting} className="rounded-lg p-2 text-gray-500 hover:bg-[#F2EFE8] hover:text-gray-800 disabled:opacity-50" aria-label="Close delete confirmation">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-5 py-6 text-sm text-gray-700">Are you sure to want to delete this activity?</div>
            <div className="flex justify-end gap-3 border-t border-[#EFECE5] px-5 py-4">
              <button type="button" onClick={() => setActivityPendingDeletion(null)} disabled={deleting} className="rounded-lg border border-[#EFECE5] bg-[#F2EFE8] px-4 py-2 text-sm font-medium text-gray-700 disabled:opacity-50">
                Cancel
              </button>
              <button type="button" onClick={() => void handleDelete()} disabled={deleting} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <Toast message={toast} type={toastType} onClose={() => setToast(null)} />}
    </div>
  );
}

function DetailCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#EFECE5] p-3">
      <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</div>
      <div className="mt-2 font-medium text-gray-900">{value}</div>
    </div>
  );
}
