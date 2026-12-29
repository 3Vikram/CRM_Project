import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity as ActivityIcon,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bot,
  BriefcaseBusiness,
  CheckCircle2,
  CircleDollarSign,
  FileText,
  Download,
  FileSpreadsheet,
  Mail,
  Package,
  RefreshCw,
  Search,
  Send,
  X,
  ArrowUpDown,
  Target,
  Users,
} from 'lucide-react'
import { Toast } from '@/sales/components/toast'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Funnel,
  FunnelChart,
  Legend,
  LabelList,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { LabelProps, LegendPayload, XAxisTickContentProps, YAxisTickContentProps } from 'recharts'
import {
  AnalyticsFilters,
  AnalyticsPeriod,
  AnalyticsRow,
  AssistantResult,
  GeneratedSalesPerformanceReport,
  SalesPerformanceEmailResult,
  SalesAnalytics,
  SalesPerformanceReportType,
  salesAnalyticsApi,
} from '../lib/salesAnalyticsApi'

const reportOptions = [
  { label: 'Revenue & Margin', path: '/reports/revenue-margin', icon: CircleDollarSign },
  { label: 'Top 10 Customers', path: '/reports/top-customers', icon: Users },
  { label: 'Top 10 Employees', path: '/reports/top-employees', icon: BriefcaseBusiness },
  { label: 'Top 10 Products', path: '/reports/top-products', icon: Package },
  { label: 'Usage Reports', path: '/reports/usage', icon: BarChart3 },
  { label: 'Funnel Analysis Reports', path: '/reports/funnel-analysis', icon: Target },
  { label: 'Team Analysis Reports', path: '/reports/team-analysis', icon: CheckCircle2 },
  { label: 'Product Analysis Reports', path: '/reports/product-analysis', icon: Package },
]

const periods: { value: AnalyticsPeriod; label: string }[] = [
  { value: 'daily', label: 'Today' },
  { value: 'weekly', label: 'This Week' },
  { value: 'monthly', label: 'This Month' },
  { value: 'quarterly', label: 'This Quarter' },
  { value: 'half-yearly', label: 'Half-Yearly' },
  { value: 'yearly', label: 'This Year' },
  { value: 'custom', label: 'Custom Date Range' },
]

const palette = ['#2563eb', '#0d9488', '#f59e0b', '#8b5cf6', '#ec4899', '#64748b']
const reportTooltipProps = {
  contentStyle: {
    backgroundColor: '#fff',
    border: '1px solid #cbd5e1',
    borderRadius: 8,
    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.12)',
    fontSize: 12,
    maxWidth: 240,
    padding: '8px 10px',
  },
  itemStyle: { color: '#334155', whiteSpace: 'normal' as const, overflowWrap: 'anywhere' as const },
  labelStyle: { color: '#0f172a', fontWeight: 600, whiteSpace: 'normal' as const, overflowWrap: 'anywhere' as const },
  wrapperStyle: { left: 'auto', right: 0, transform: 'none', zIndex: 20 },
}
const money = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})
const compactMoney = (value: number) => `₹${Intl.NumberFormat('en-IN', {
  notation: 'compact',
  maximumFractionDigits: 1,
}).format(value || 0)}`
const countValue = (value: number) => new Intl.NumberFormat('en-IN').format(value || 0)
const formatDate = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const getAnalyticsDateRange = (periodLabel: string) => {
  const match = /^(\d{4}-\d{2}-\d{2})\s+–\s+(\d{4}-\d{2}-\d{2})$/.exec(periodLabel)
  if (!match) throw new Error('Unable to determine the selected reporting dates.')
  return { startDate: match[1], endDate: match[2] }
}

const getReportDates = (reportType: SalesPerformanceReportType, value = formatDate(new Date())) => {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day || 1)
  if (reportType === 'custom') return { startDate: value, endDate: value }
  if (reportType === 'yearly') {
    return { startDate: `${year}-01-01`, endDate: `${year}-12-31` }
  }
  if (reportType === 'quarterly') {
    const firstMonth = Math.floor(date.getMonth() / 3) * 3
    return {
      startDate: formatDate(new Date(year, firstMonth, 1)),
      endDate: formatDate(new Date(year, firstMonth + 3, 0)),
    }
  }
  return {
    startDate: formatDate(new Date(year, month - 1, 1)),
    endDate: formatDate(new Date(year, month, 0)),
  }
}

const isReportRangeAligned = (
  reportType: SalesPerformanceReportType,
  startDate: string,
  endDate: string,
) => reportType === 'custom' || (
  Boolean(startDate && endDate)
  && getReportDates(reportType, startDate).startDate === startDate
  && getReportDates(reportType, startDate).endDate === endDate
)

const isNonEmpty = (value: string) => value.length > 0

function CategoryAxisTick({
  x,
  y,
  payload,
  textAnchor,
  maxCharacters = 22,
}: YAxisTickContentProps & { maxCharacters?: number }) {
  const label = String(payload?.value ?? '')
  const truncated = label.length > maxCharacters
    ? `${label.slice(0, maxCharacters - 1)}…`
    : label

  return (
    <g transform={`translate(${Number(x)}, ${Number(y)})`}>
      <text textAnchor={textAnchor} dominantBaseline="central" fill="#64748b" fontSize={10}>
        {truncated}
        {truncated !== label && <title>{label}</title>}
      </text>
    </g>
  )
}

function EmployeeAxisTick({
  angle,
  x,
  y,
  payload,
  textAnchor,
  maxCharacters = 12,
}: XAxisTickContentProps & { maxCharacters?: number }) {
  const label = String(payload?.value ?? '')
  const truncated = label.length > maxCharacters
    ? `${label.slice(0, maxCharacters - 1)}…`
    : label

  return (
    <g transform={`translate(${Number(x)}, ${Number(y)}) rotate(${angle})`}>
      <text textAnchor={textAnchor} dominantBaseline="central" fill="#64748b" fontSize={9}>
        {truncated}
        {truncated !== label && <title>{label}</title>}
      </text>
    </g>
  )
}

function FunnelStageLabel({ value, x, y, textAnchor }: LabelProps) {
  const label = String(value ?? '')
  const truncated = label.length > 18 ? `${label.slice(0, 17)}…` : label

  return (
    <text x={Number(x)} y={Number(y)} textAnchor={textAnchor || 'start'} dominantBaseline="central" fill="#475569" fontSize={10}>
      {truncated}
      {truncated !== label && <title>{label}</title>}
    </text>
  )
}

function WrappedLegend({ payload }: { payload?: ReadonlyArray<LegendPayload> }) {
  return (
    <div className="flex w-full flex-wrap justify-center gap-x-3 gap-y-1 px-2 text-[10px] leading-4 text-slate-600">
      {payload?.map((entry, index) => (
        <span key={`${String(entry.dataKey ?? entry.value ?? 'legend')}-${index}`} className="inline-flex max-w-full items-center gap-1">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: entry.color || '#64748b' }} />
          <span className="max-w-40 truncate" title={String(entry.value ?? '')}>{String(entry.value ?? '')}</span>
        </span>
      ))}
    </div>
  )
}

const getHorizontalChartHeight = (rows?: readonly unknown[]) =>
  Math.max(280, Math.min(480, (rows?.length ?? 0) * 36 + 80))

function ChartCard({
  title,
  subtitle,
  empty,
  emptyMessage = 'No records are available for this report in the selected period.',
  children,
  className = '',
  chartHeight = 280,
}: {
  title: string
  subtitle?: string
  empty: boolean
  emptyMessage?: string
  children: ReactNode
  className?: string
  chartHeight?: number
}) {
  return (
    <section className={`h-full min-w-0 overflow-visible rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}>
      <div className="mb-3 min-w-0">
        <h2 className="break-words text-base font-semibold leading-5 text-slate-900">{title}</h2>
        {subtitle && <p className="mt-1 break-words text-xs leading-4 text-slate-500">{subtitle}</p>}
      </div>
      {empty
        ? <div className="flex min-h-[88px] items-center justify-center rounded-lg bg-slate-50 px-5 text-center text-sm text-slate-500">{emptyMessage}</div>
        : <div className="relative w-full overflow-visible" style={{ height: chartHeight, minWidth: 0 }}>{children}</div>}
    </section>
  )
}

function MetricCard({
  label,
  value,
  change,
  icon: Icon,
  color,
  isCurrency = false,
}: {
  label: string
  value: number | null
  change: number | null
  icon: typeof CircleDollarSign
  color: string
  isCurrency?: boolean
}) {
  const positive = change !== null && change >= 0
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-2 truncate text-2xl font-semibold tracking-tight text-slate-900">
            {value === null ? '—' : isCurrency ? money.format(value) : countValue(value)}
          </p>
        </div>
        <div className={`rounded-lg p-2 ${color}`}><Icon className="h-5 w-5" /></div>
      </div>
      <div className="mt-3 flex min-h-5 items-center gap-1 text-xs">
        {change === null
          ? <span className="text-slate-400">No previous-period comparison</span>
          : <>
            {positive
              ? <ArrowUpRight className="h-4 w-4 text-emerald-600" />
              : <ArrowDownRight className="h-4 w-4 text-rose-600" />}
            <span className={positive ? 'font-medium text-emerald-700' : 'font-medium text-rose-700'}>
              {Math.abs(change).toFixed(1)}%
            </span>
            <span className="text-slate-400">vs previous period</span>
          </>}
      </div>
    </section>
  )
}

function EmptyChart(rows: AnalyticsRow[] | undefined, field: keyof AnalyticsRow) {
  return !rows?.length || rows.every((row) => !Number(row[field] || 0))
}

function PiePanel({
  title,
  subtitle,
  rows,
  nameKey,
  valueKey,
  emptyMessage = 'No matching records are available in the selected period.',
}: {
  title: string
  subtitle: string
  rows: AnalyticsRow[] | undefined
  nameKey: keyof AnalyticsRow
  valueKey: keyof AnalyticsRow
  emptyMessage?: string
}) {
  const data = (rows || []).map((row) => ({
    name: String(row[nameKey] || 'Not recorded'),
    value: Number(row[valueKey] || 0),
  })).filter((row) => row.value > 0)

  return (
    <ChartCard title={title} subtitle={subtitle} empty={!data.length} emptyMessage={emptyMessage} chartHeight={320}>
      <div className="flex h-full min-w-0 flex-col">
        <div className="min-h-0 min-w-0 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius="72%" innerRadius="40%" paddingAngle={2}>
                {data.map((row, index) => <Cell key={`${row.name}-${index}`} fill={palette[index % palette.length]} />)}
              </Pie>
              <Tooltip {...reportTooltipProps} formatter={(value) => countValue(Number(value))} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div aria-label={`${title} legend`} className="mt-1 flex max-h-[76px] shrink-0 flex-wrap justify-center gap-x-3 gap-y-1 overflow-y-auto px-1 text-[10px] leading-4 text-slate-600">
          {data.map((row, index) => (
            <span key={`${row.name}-${index}`} className="inline-flex max-w-full items-start gap-1" title={row.name}>
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: palette[index % palette.length] }} />
              <span className="max-w-40 break-words">{row.name}</span>
            </span>
          ))}
        </div>
      </div>
    </ChartCard>
  )
}

export default function ReportsPage() {
  const [period, setPeriod] = useState<AnalyticsPeriod>('monthly')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [data, setData] = useState<SalesAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState('')
  const [pdfExporting, setPdfExporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [question, setQuestion] = useState('')
  const [assistantLoading, setAssistantLoading] = useState(false)
  const [assistantError, setAssistantError] = useState('')
  const [assistantResult, setAssistantResult] = useState<AssistantResult | null>(null)
  const [dateError, setDateError] = useState('')
  const [reportDialogOpen, setReportDialogOpen] = useState(false)
  const [reportType, setReportType] = useState<SalesPerformanceReportType>('monthly')
  const [reportStartDate, setReportStartDate] = useState(() => getReportDates('monthly').startDate)
  const [reportEndDate, setReportEndDate] = useState(() => getReportDates('monthly').endDate)
  const [reportGenerating, setReportGenerating] = useState(false)
  const [reportError, setReportError] = useState('')
  const [generatedReport, setGeneratedReport] = useState<GeneratedSalesPerformanceReport | null>(null)
  const [emailDialogOpen, setEmailDialogOpen] = useState(false)
  const [emailAddress, setEmailAddress] = useState('')
  const [emailSubject, setEmailSubject] = useState('')
  const [emailMessage, setEmailMessage] = useState('')
  const [emailSending, setEmailSending] = useState(false)
  const [emailStatusChecking, setEmailStatusChecking] = useState(false)
  const [emailStatusResult, setEmailStatusResult] = useState<SalesPerformanceEmailResult | null>(null)
  const [emailError, setEmailError] = useState('')
  const [toastMessage, setToastMessage] = useState('')
  const [toastType, setToastType] = useState<'success' | 'error'>('success')
  const [tableView, setTableView] = useState<'revenue' | 'customers' | 'employees' | 'products'>('revenue')
  const [tableSearch, setTableSearch] = useState('')
  const [sortAscending, setSortAscending] = useState(false)
  const emailSubmissionLock = useRef(false)

  const filters = useMemo<AnalyticsFilters>(() => ({
    period,
    ...(period === 'custom' ? { startDate, endDate } : {}),
  }), [period, startDate, endDate])
  const customRangeReady = period !== 'custom' || (isNonEmpty(startDate) && isNonEmpty(endDate))

  useEffect(() => {
    if (!customRangeReady) {
      setLoading(false)
      setData(null)
      return
    }

    let active = true
    setLoading(true)
    setError('')
    salesAnalyticsApi.getAnalytics(filters)
      .then((result) => {
        if (active) setData(result)
      })
      .catch((cause: unknown) => {
        if (active) {
          setData(null)
          setError(cause instanceof Error ? cause.message : 'Unable to load Sales analytics.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [filters, customRangeReady, reloadKey])

  const updatePeriod = (value: AnalyticsPeriod) => {
    setPeriod(value)
    setDateError('')
    if (value === 'custom') {
      const today = formatDate(new Date())
      setStartDate(today)
      setEndDate(today)
    }
  }

  const changeCustomDate = (which: 'start' | 'end', value: string) => {
    const nextStart = which === 'start' ? value : startDate
    const nextEnd = which === 'end' ? value : endDate
    if (nextStart && nextEnd && nextStart > nextEnd) {
      setDateError('Start date must be on or before the end date.')
      return
    }
    setDateError('')
    if (which === 'start') setStartDate(value)
    else setEndDate(value)
  }

  const handleExcelExport = async () => {
    setExporting(true)
    setError('')
    try {
      const file = await salesAnalyticsApi.exportExcel(filters)
      const objectUrl = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = 'sales-analytics.xlsx'
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(objectUrl)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to export the Sales report.')
    } finally {
      setExporting(false)
    }
  }

  const handlePdfExport = async () => {
    if (!data) return
    setPdfExporting(true)
    setError('')
    try {
      const { startDate: reportStartDate, endDate: reportEndDate } = getAnalyticsDateRange(data.periodLabel)
      const reportType: SalesPerformanceReportType = period === 'monthly' || period === 'quarterly' || period === 'yearly'
        ? period
        : 'custom'
      const generated = await salesAnalyticsApi.downloadPerformanceReport({
        reportType,
        startDate: reportStartDate,
        endDate: reportEndDate,
      })
      const pdfHeader = await generated.file.slice(0, 5).text()
      if (pdfHeader !== '%PDF-') throw new Error('The report service returned an invalid PDF.')

      const objectUrl = URL.createObjectURL(generated.file)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = generated.filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (cause) {
      console.error('Sales analytics PDF export failed.', cause)
      setError(cause instanceof Error ? cause.message : 'Unable to generate the PDF report.')
    } finally {
      setPdfExporting(false)
    }
  }

  const updateReportType = (value: SalesPerformanceReportType) => {
    const range = getReportDates(value)
    setReportType(value)
    setReportStartDate(range.startDate)
    setReportEndDate(range.endDate)
    setReportError('')
  }

  const updateReportDate = (field: 'start' | 'end', value: string) => {
    setReportError('')
    if (reportType !== 'custom') {
      const range = value ? getReportDates(reportType, value) : { startDate: '', endDate: '' }
      setReportStartDate(range.startDate)
      setReportEndDate(range.endDate)
      return
    }
    if (field === 'start') setReportStartDate(value)
    else setReportEndDate(value)
  }

  const handleGeneratePerformanceReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!reportStartDate || !reportEndDate) {
      setReportError('Please select both report dates.')
      return
    }
    if (reportStartDate > reportEndDate) {
      setReportError('Report start date must be on or before the end date.')
      return
    }
    if (!isReportRangeAligned(reportType, reportStartDate, reportEndDate)) {
      const label = reportType === 'monthly' ? 'a complete calendar month'
        : reportType === 'quarterly' ? 'a complete calendar quarter'
          : 'a complete calendar year'
      setReportError(`Please select ${label}, or choose Custom Date Range.`)
      return
    }

    setReportGenerating(true)
    setReportError('')
    try {
      const generated = await salesAnalyticsApi.generatePerformanceReport({
        reportType,
        startDate: reportStartDate,
        endDate: reportEndDate,
      })
      setGeneratedReport(generated)
      setEmailStatusResult(null)
      setReportDialogOpen(false)
      setToastType('success')
      setToastMessage('Sales Performance Report generated.')
    } catch (cause) {
      setReportError(cause instanceof Error ? cause.message : 'Unable to generate the Sales Performance Report.')
    } finally {
      setReportGenerating(false)
    }
  }

  const downloadPerformanceReport = () => {
    if (!generatedReport) return
    const bytes = Uint8Array.from(atob(generatedReport.pdfBase64), (character) => character.charCodeAt(0))
    const file = new Blob([bytes], { type: 'application/pdf' })
    const objectUrl = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = generatedReport.filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(objectUrl)
  }

  const openEmailDialog = () => {
    if (!generatedReport) return
    setEmailSubject(`Sales Performance Report – ${generatedReport.report.periodLabel} – Synov IT Services`)
    setEmailMessage([
      'Dear Manager,',
      '',
      `Please find attached the Sales Performance Report for ${generatedReport.report.periodLabel}.`,
      '',
      'The report includes an overview of sales performance, lead conversion, revenue performance, customer acquisition, employee performance, quotation performance and key management observations.',
      '',
      'Kindly review the attached report.',
      '',
      'Regards,',
      'Sales Department',
      'Synov IT Services',
    ].join('\n'))
    setEmailError('')
    setEmailDialogOpen(true)
  }

  const handleSendPerformanceReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!generatedReport || emailSubmissionLock.current) return
    if (emailStatusResult?.status === 'unknown' || emailStatusResult?.status === 'processing') {
      setEmailError('Check the current email status before retrying this recipient.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddress.trim())) {
      setEmailError('Enter a valid recipient email address.')
      return
    }
    if (!emailSubject.trim() || emailSubject.length > 200) {
      setEmailError('Enter an email subject of 200 characters or fewer.')
      return
    }
    if (!emailMessage.trim() || emailMessage.length > 10000) {
      setEmailError('Enter an email message of 10,000 characters or fewer.')
      return
    }

    emailSubmissionLock.current = true
    setEmailSending(true)
    setEmailError('')
    setEmailStatusResult({ status: 'processing', message: 'Submitting the report to the email provider…' })
    try {
      const result = await salesAnalyticsApi.emailPerformanceReport({
        reportId: generatedReport.reportId,
        pdfBase64: generatedReport.pdfBase64,
        pdfToken: generatedReport.pdfToken,
        filename: generatedReport.filename,
        recipient: emailAddress.trim(),
        subject: emailSubject.trim(),
        message: emailMessage.trim(),
      })
      setEmailStatusResult(result)
      if (result.status === 'accepted') {
        setEmailDialogOpen(false)
        setToastType('success')
        setToastMessage(`${result.message}${result.messageId ? ` Message ID: ${result.messageId}` : ''}`)
      } else {
        setEmailError(result.message)
        setToastType('error')
        setToastMessage(result.message)
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Unable to determine the Sales Performance email status.'
      setEmailStatusResult({ status: 'unknown', message })
      setEmailError(message)
      setToastType('error')
      setToastMessage(message)
    } finally {
      emailSubmissionLock.current = false
      setEmailSending(false)
    }
  }

  const handleCheckEmailStatus = async () => {
    if (!generatedReport || !emailAddress.trim() || emailStatusChecking || emailSending) return
    setEmailStatusChecking(true)
    setEmailError('')
    try {
      const result = await salesAnalyticsApi.getPerformanceEmailStatus({
        reportId: generatedReport.reportId,
        recipient: emailAddress.trim(),
      })
      setEmailStatusResult(result)
      if (result.status === 'accepted') {
        setEmailDialogOpen(false)
        setToastType('success')
        setToastMessage(`${result.message}${result.messageId ? ` Message ID: ${result.messageId}` : ''}`)
      } else if (result.status === 'failed' || result.status === 'unknown') {
        setEmailError(result.message)
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Unable to check the Sales Performance email status.'
      setEmailStatusResult({ status: 'unknown', message })
      setEmailError(message)
    } finally {
      setEmailStatusChecking(false)
    }
  }

  const handleAssistantSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!question.trim()) return
    setAssistantLoading(true)
    setAssistantError('')
    setAssistantResult(null)
    try {
      const answer = await salesAnalyticsApi.askAssistant(question.trim(), filters)
      setAssistantResult(answer)
    } catch (cause) {
      setAssistantError(cause instanceof Error ? cause.message : 'The Sales AI assistant could not answer this question.')
    } finally {
      setAssistantLoading(false)
    }
  }

  const chartData = data?.charts
  const totalFunnelLeads = chartData?.funnel.reduce((sum, row) => sum + Number(row.count || 0), 0) || 0
  const emailStatusNeedsCheck = emailStatusResult?.status === 'unknown' || emailStatusResult?.status === 'processing'
  const emailStatusLabel = emailStatusResult?.status === 'accepted'
    ? 'Accepted by email provider'
    : emailStatusResult?.status === 'failed'
      ? 'Failed'
      : emailStatusResult?.status === 'processing'
        ? 'Processing'
        : emailStatusResult?.status === 'not_found'
          ? 'No attempt recorded'
          : emailStatusResult?.status === 'unknown'
            ? 'Unknown'
            : ''
  const emailStatusStyle = emailStatusResult?.status === 'failed' || emailStatusResult?.status === 'unknown'
    ? 'border-amber-200 bg-amber-50 text-amber-900'
    : emailStatusResult?.status === 'accepted'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
      : 'border-slate-200 bg-slate-50 text-slate-700'
  const assistantChart = useMemo(() => {
    if (!chartData || !assistantResult?.chartKey) return null
    const chart = {
      revenueTrend: { title: 'Revenue trend', rows: chartData.revenueTrend, category: 'label', metric: 'revenue', currency: true },
      customers: { title: 'Customer revenue', rows: chartData.customerRevenue, category: 'customer', metric: 'revenue', currency: true },
      quotations: { title: 'Quotations by customer', rows: chartData.quotationsByCustomer, category: 'customer', metric: 'quotations', currency: false },
      employees: { title: 'Employee revenue', rows: chartData.employeeRevenue, category: 'employee', metric: 'revenue', currency: true },
      funnel: { title: 'Lead funnel', rows: chartData.funnel, category: 'stage', metric: 'count', currency: false },
      products: { title: 'Product revenue', rows: chartData.productRevenue, category: 'product', metric: 'revenue', currency: true },
      activities: { title: 'Activity volume', rows: chartData.activityTrend, category: 'label', metric: 'count', currency: false },
    }[assistantResult.chartKey as 'revenueTrend' | 'customers' | 'quotations' | 'employees' | 'funnel' | 'products' | 'activities']
    return chart?.rows.length ? chart : null
  }, [assistantResult, chartData])
  const tableRows = useMemo(() => {
    if (!data) return []
    const rows = tableView === 'revenue'
      ? data.breakdown.revenue.map((row) => ({
        item: row.customer,
        detail: `${row.product} · ${row.employee}`,
        revenue: row.revenue,
        date: row.date,
      }))
      : data.breakdown[tableView].map((row) => ({
        item: String(row[tableView === 'customers' ? 'customer' : tableView === 'employees' ? 'employee' : 'product'] || 'Not recorded'),
        detail: `${countValue(Number(row.deals || 0))} deal${row.deals === 1 ? '' : 's'}`,
        revenue: Number(row.revenue || 0),
        date: '',
      }))
    const query = tableSearch.trim().toLowerCase()
    return rows
      .filter((row) => !query || `${row.item} ${row.detail} ${row.date}`.toLowerCase().includes(query))
      .sort((left, right) => (left.revenue - right.revenue) * (sortAscending ? 1 : -1))
      .slice(0, 100)
  }, [data, tableView, tableSearch, sortAscending])
  const suggestions = [
    'Show me this period’s sales performance',
    'Which employee generated the highest revenue?',
    'Which leads are pending conversion?',
    'Show overdue activities',
  ]

  return (
    <div className="reports-analytics mx-auto max-w-[1500px] space-y-5 pb-8">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 flex-1 text-2xl font-semibold tracking-tight text-slate-900">Sales Reports &amp; Analytics</h1>
        <select value={period} onChange={(event) => updatePeriod(event.target.value as AnalyticsPeriod)} className="h-10 min-w-48 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100">
          {periods.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
        </select>
        {period === 'custom' && <>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">Start date
            <input type="date" value={startDate} max={endDate || undefined} onChange={(event) => changeCustomDate('start', event.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">End date
            <input type="date" value={endDate} min={startDate || undefined} onChange={(event) => changeCustomDate('end', event.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800" />
          </label>
        </>}
        <button type="button" onClick={() => { setReportError(''); setReportDialogOpen(true) }} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800">
          <FileText className="h-4 w-4" /> Generate Sales Report
        </button>
        <button type="button" onClick={handlePdfExport} disabled={!data || loading || pdfExporting} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
          {pdfExporting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {pdfExporting ? 'Generating PDF…' : 'Download PDF'}
        </button>
        <button type="button" onClick={handleExcelExport} disabled={!data || loading || exporting} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50">
          {exporting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
          {exporting ? 'Exporting…' : 'Export Excel'}
        </button>
      </header>
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-2">
          {loading && <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />}
          {/* {loading ? 'Updating reports…' : data ? 'Filters apply to all charts, summaries and exports' : 'Select a period to load reports'} */}
        </span>
        {dateError && <p role="alert" className="text-sm text-rose-700">{dateError}</p>}
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
          <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="ml-3 font-semibold underline">Retry</button>
        </div>
      )}

      <div className="space-y-5">
        <section aria-label="Report summary" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          <MetricCard label="Total Revenue" value={data?.kpis.totalRevenue ?? null} change={data?.changes.totalRevenue ?? null} icon={CircleDollarSign} color="bg-blue-50 text-blue-700" isCurrency />
          <MetricCard label="Total Quotations" value={data?.kpis.totalQuotations ?? null} change={data?.changes.totalQuotations ?? null} icon={FileSpreadsheet} color="bg-violet-50 text-violet-700" />
          <MetricCard label="Total Customers" value={data?.kpis.customers ?? null} change={data?.changes.customers ?? null} icon={Users} color="bg-cyan-50 text-cyan-700" />
          <MetricCard label="Total Leads" value={data?.kpis.totalLeads ?? null} change={data?.changes.opportunities ?? null} icon={Target} color="bg-amber-50 text-amber-700" />
          <MetricCard label="Converted Leads" value={data?.kpis.convertedLeads ?? null} change={data?.changes.convertedLeads ?? null} icon={CheckCircle2} color="bg-emerald-50 text-emerald-700" />
          <MetricCard label="Pending Follow-Ups" value={data?.kpis.pendingFollowUps ?? null} change={data?.changes.pendingFollowUps ?? null} icon={ActivityIcon} color="bg-rose-50 text-rose-700" />
        </section>

        {loading && !data
          ? <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Loading authorized Sales analytics…</div>
          : error
            ? <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Charts are unavailable until the analytics request succeeds.</div>
            : <>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <section aria-label="Revenue reports" className="contents">
                <ChartCard title="Revenue Trend" subtitle="Actual revenue by day or month in the selected period" empty={EmptyChart(chartData?.revenueTrend, 'revenue')}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData?.revenueTrend} margin={{ top: 8, right: 12, bottom: 4, left: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={24} />
                      <YAxis tickFormatter={compactMoney} tick={{ fontSize: 11 }} width={68} />
                      <Tooltip {...reportTooltipProps} formatter={(value) => money.format(Number(value || 0))} />
                      <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#2563eb" strokeWidth={2.5} dot={{ r: 4, fill: '#2563eb', strokeWidth: 2 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>
                <ChartCard title="Revenue vs Margin" subtitle="Financial totals from recorded CRM order forms" empty={EmptyChart(chartData?.revenueMarginByMonth, 'revenue')}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData?.revenueMarginByMonth} margin={{ top: 8, right: 12, bottom: 4, left: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={compactMoney} tick={{ fontSize: 11 }} width={68} />
                      <Tooltip {...reportTooltipProps} formatter={(value) => money.format(Number(value || 0))} />
                      <Legend content={<WrappedLegend />} />
                      <Bar dataKey="revenue" name="Revenue" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="margin" name="Margin" fill="#0d9488" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
                </section>
                <section aria-label="Customer acquisition report" className="contents">
                <ChartCard title="New Customers Over Time" subtitle="New CRM customers created during the period" empty={EmptyChart(chartData?.customerAcquisition, 'count')}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData?.customerAcquisition} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={24} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
                      <Tooltip {...reportTooltipProps} />
                      <Line type="monotone" dataKey="count" name="New customers" stroke="#06b6d4" strokeWidth={2.5} dot={{ r: 4, fill: '#06b6d4', strokeWidth: 2 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>
              </section>

              <section aria-label="Lead and funnel reports" className="contents">
                <ChartCard title="Lead Conversion Funnel" subtitle="Authorized lead pipeline created through the selected period end" empty={EmptyChart(chartData?.funnel, 'count')} emptyMessage="No authorized leads are on record through this period end." chartHeight={getHorizontalChartHeight(chartData?.funnel)}>
                  <ResponsiveContainer width="100%" height="100%">
                    <FunnelChart margin={{ top: 12, right: 100, bottom: 12, left: 24 }}>
                      <Tooltip {...reportTooltipProps} />
                      <Funnel data={chartData?.funnel} dataKey="count" nameKey="stage" isAnimationActive>
                        {(chartData?.funnel || []).map((row, index) => (
                          <Cell key={row.stage || index} fill={palette[index % palette.length]} />
                        ))}
                        <LabelList dataKey="stage" position="right" content={(props) => <FunnelStageLabel {...props} />} />
                      </Funnel>
                    </FunnelChart>
                  </ResponsiveContainer>
                </ChartCard>
                <PiePanel title="Lead Sources" subtitle="Source breakdown for the pipeline through period end" rows={chartData?.leadSources} nameKey="source" valueKey="count" emptyMessage="No lead sources are recorded for the authorized pipeline." />
                <PiePanel title="Converted vs Pending Leads" subtitle="Current outcome for opportunities created through period end" rows={chartData?.leadConversion} nameKey="status" valueKey="count" emptyMessage="No authorized opportunities are on record through this period end." />
              </section>

              <section aria-label="Customer reports" className="contents">
                <ChartCard title="Top 10 Customers by Revenue" subtitle="Revenue from order forms" empty={EmptyChart(chartData?.customerRevenue, 'revenue')} emptyMessage="Customer revenue is unavailable because no financial order forms match this period. Customer and quotation reports remain available." chartHeight={getHorizontalChartHeight(chartData?.customerRevenue)}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData?.customerRevenue} layout="vertical" margin={{ top: 4, right: 20, bottom: 4, left: 4 }} barCategoryGap={8}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" tickFormatter={compactMoney} tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="customer" width={150} tick={(props) => <CategoryAxisTick {...props} />} tickLine={false} interval={0} />
                      <Tooltip {...reportTooltipProps} formatter={(value) => money.format(Number(value || 0))} />
                      <Bar dataKey="revenue" name="Revenue" fill="#0d9488" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
                <PiePanel title="Customer Distribution" subtitle="Customer account type as of period end" rows={chartData?.customerDistribution} nameKey="accountType" valueKey="count" emptyMessage="No authorized customer records are available as of the selected period." />
                <ChartCard title="Customers with Most Quotations" subtitle="Quotation records grouped by customer" empty={EmptyChart(chartData?.quotationsByCustomer, 'quotations')} emptyMessage="No quotation records were created in the selected period." chartHeight={getHorizontalChartHeight(chartData?.quotationsByCustomer)}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData?.quotationsByCustomer} layout="vertical" margin={{ top: 4, right: 20, bottom: 4, left: 4 }} barCategoryGap={8}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="customer" width={150} tick={(props) => <CategoryAxisTick {...props} />} tickLine={false} interval={0} />
                      <Tooltip {...reportTooltipProps} />
                      <Bar dataKey="quotations" name="Quotations" fill="#0891b2" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
              </section>

              <section aria-label="Employee reports" className="contents">
                <ChartCard title="Employee Performance" subtitle="Revenue by employee from order forms" empty={EmptyChart(chartData?.employeeRevenue, 'revenue')} emptyMessage="Employee revenue is unavailable because no financial order forms match this period.">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData?.employeeRevenue} margin={{ top: 8, right: 12, bottom: 22, left: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis dataKey="employee" angle={-35} textAnchor="end" interval={0} height={68} tick={(props) => <EmployeeAxisTick {...props} maxCharacters={9} />} />
                      <YAxis tickFormatter={compactMoney} tick={{ fontSize: 10 }} width={66} />
                      <Tooltip {...reportTooltipProps} formatter={(value) => money.format(Number(value || 0))} />
                      <Bar dataKey="revenue" name="Revenue" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
                <ChartCard title="Leads Assigned vs Converted" subtitle="Lead assignment and conversion by employee" empty={EmptyChart(chartData?.employeePerformance, 'leadsAssigned')} emptyMessage="No leads were assigned to employees in this period.">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData?.employeePerformance} margin={{ top: 8, right: 12, bottom: 22, left: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="employee" angle={-35} textAnchor="end" interval={0} height={68} tick={(props) => <EmployeeAxisTick {...props} maxCharacters={9} />} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={32} />
                      <Tooltip {...reportTooltipProps} />
                      <Legend content={<WrappedLegend />} />
                      <Bar dataKey="leadsAssigned" name="Assigned leads" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="leadsConverted" name="Converted leads" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
                <ChartCard title="Activities Completed by Employee" subtitle="Completed activities assigned to each employee" empty={EmptyChart(chartData?.completedActivitiesByEmployee, 'count')} emptyMessage="No activities were completed in this period." chartHeight={getHorizontalChartHeight(chartData?.completedActivitiesByEmployee)}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData?.completedActivitiesByEmployee} layout="vertical" margin={{ top: 4, right: 20, bottom: 4, left: 4 }} barCategoryGap={8}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="employee" width={150} tick={(props) => <CategoryAxisTick {...props} maxCharacters={22} />} tickLine={false} interval={0} />
                      <Tooltip {...reportTooltipProps} />
                      <Bar dataKey="count" name="Completed activities" fill="#0d9488" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
              </section>

              <section aria-label="Product reports" className="contents">
                <ChartCard title="Product-wise Revenue" subtitle="Top products with financial order form records" empty={EmptyChart(chartData?.productRevenue, 'revenue')} emptyMessage="Product revenue is unavailable because no financial order forms match this period." chartHeight={getHorizontalChartHeight(chartData?.productRevenue)}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData?.productRevenue} layout="vertical" margin={{ top: 4, right: 20, bottom: 4, left: 4 }} barCategoryGap={8}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" tickFormatter={compactMoney} tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="product" width={150} tick={(props) => <CategoryAxisTick {...props} maxCharacters={22} />} tickLine={false} interval={0} />
                      <Tooltip {...reportTooltipProps} formatter={(value) => money.format(Number(value || 0))} />
                      <Bar dataKey="revenue" name="Revenue" fill="#f59e0b" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
                <PiePanel title="Product Performance Distribution" subtitle="Units sold in financial order forms" rows={chartData?.productQuantities} nameKey="product" valueKey="quantity" emptyMessage="Units sold are unavailable because no financial order forms match this period." />
                <ChartCard title="Products in Quotations" subtitle="Requested quantities from quotation product records" empty={EmptyChart(chartData?.productQuotationCounts, 'quantity')} emptyMessage="No quotation product details are available for this period." chartHeight={getHorizontalChartHeight(chartData?.productQuotationCounts)}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData?.productQuotationCounts} layout="vertical" margin={{ top: 4, right: 36, bottom: 4, left: 4 }} barCategoryGap={8}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} domain={[0, 'dataMax + 1']} tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="product" width={150} tick={(props) => <CategoryAxisTick {...props} maxCharacters={22} />} tickLine={false} interval={0} />
                      <Tooltip {...reportTooltipProps} formatter={(value) => countValue(Number(value || 0))} />
                      <Bar dataKey="quantity" name="Quoted quantity" fill="#f97316" radius={[0, 4, 4, 0]}>
                        <LabelList dataKey="quantity" position="right" fill="#9a3412" fontSize={10} formatter={(value) => countValue(Number(value || 0))} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
              </section>

              <section aria-label="Activity reports" className="contents">
                <ChartCard title="Daily Activities" subtitle="Activities grouped by activity date" empty={EmptyChart(chartData?.activityTrend, 'count')} emptyMessage="No activities have an activity date in this selected period.">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData?.activityTrend} margin={{ top: 8, right: 10, bottom: 4, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} minTickGap={24} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={30} />
                      <Tooltip {...reportTooltipProps} />
                      <Line type="monotone" dataKey="count" name="Activities" stroke="#ec4899" strokeWidth={2.5} dot={{ r: 4, fill: '#ec4899', strokeWidth: 2 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>
                <PiePanel title="Completed vs Pending Activities" subtitle="Activity status in the selected period" rows={chartData?.activityCompletion} nameKey="status" valueKey="count" emptyMessage="No activities are dated in the selected period." />
                <PiePanel title="Activity Type Distribution" subtitle="Activity types from recorded interactions" rows={chartData?.activityByType} nameKey="type" valueKey="count" emptyMessage="No activity types are recorded for this period." />
                <ChartCard title="Follow-Ups and Overdue Activities" subtitle="Follow-up dates within the selected period" empty={EmptyChart(chartData?.followUpOverdue, 'count')} emptyMessage="No follow-ups are due within the selected period.">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData?.followUpOverdue} margin={{ top: 8, right: 16, bottom: 4, left: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
                      <Tooltip {...reportTooltipProps} />
                      <Bar dataKey="count" name="Activities" fill="#f97316" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
              </section>
              </div>
              <section aria-label="Detailed filtered report data" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Report Data</h2>
                    <p className="mt-1 text-xs text-slate-500">Search and sort actual records included in the selected period.</p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-slate-400">
                      <Search className="h-4 w-4" />
                      <input value={tableSearch} onChange={(event) => setTableSearch(event.target.value)} placeholder="Search report data" className="w-full min-w-36 text-sm text-slate-700 outline-none" />
                    </label>
                    <select aria-label="Report data category" value={tableView} onChange={(event) => setTableView(event.target.value as typeof tableView)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700">
                      <option value="revenue">Revenue records</option>
                      <option value="customers">Customers</option>
                      <option value="employees">Employees</option>
                      <option value="products">Products</option>
                    </select>
                    <button type="button" onClick={() => setSortAscending((ascending) => !ascending)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-50">
                      <ArrowUpDown className="h-4 w-4" /> Revenue {sortAscending ? 'low to high' : 'high to low'}
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr><th className="px-3 py-2.5">Customer / Item</th><th className="px-3 py-2.5">Details</th><th className="px-3 py-2.5">Date</th><th className="px-3 py-2.5 text-right">Revenue</th></tr>
                    </thead>
                    <tbody>
                      {tableRows.length
                        ? tableRows.map((row, index) => <tr key={`${row.item}-${index}`} className="border-t border-slate-100">
                          <td className="px-3 py-2.5 font-medium text-slate-800">{row.item}</td>
                          <td className="px-3 py-2.5 text-slate-500">{row.detail}</td>
                          <td className="px-3 py-2.5 text-slate-500">{row.date || '—'}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{money.format(row.revenue)}</td>
                        </tr>)
                        : <tr><td colSpan={4} className="px-3 py-8 text-center text-sm text-slate-500">No matching CRM records.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </section>
            </>}
      </div>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Detailed Reports</h2>
              <p className="mt-1 text-xs text-slate-500">Open a report for its detailed records and existing report tools.</p>
            </div>
            <ArrowRight className="h-5 w-5 text-slate-400" />
          </div>
          <nav aria-label="Detailed Sales reports" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {reportOptions.map(({ label, path, icon: Icon }) => (
              <Link key={path} to={path} className="group flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-3 text-sm font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-800">
                <span className="flex min-w-0 items-center gap-2.5"><Icon className="h-4 w-4 shrink-0 text-slate-500 group-hover:text-blue-600" /><span className="truncate">{label}</span></span>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" />
              </Link>
            ))}
          </nav>
        </div>

        <div className="rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-3">
            <div className="rounded-lg bg-blue-100 p-2 text-blue-700"><Bot className="h-5 w-5" /></div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">AI Report Assistant</h2>
              <p className="text-xs text-slate-500">Answers use authorized CRM data for the selected period.</p>
            </div>
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
            {suggestions.map((suggestion) => (
              <button key={suggestion} type="button" onClick={() => setQuestion(suggestion)} className="rounded-full border border-blue-100 bg-white/80 px-2.5 py-1.5 text-left text-xs text-slate-600 hover:border-blue-300 hover:text-blue-800">
                {suggestion}
              </button>
            ))}
          </div>
          <form onSubmit={handleAssistantSubmit} className="flex gap-2">
            <input value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={1000} placeholder="Ask about sales, leads, customers or activities…" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
            <button type="submit" disabled={assistantLoading || !question.trim()} aria-label="Ask report assistant" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
              {assistantLoading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
          {assistantError && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{assistantError}</p>}
          {assistantResult && (
            <div className="mt-3 rounded-lg border border-blue-100 bg-white p-3">
              <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{assistantResult.answer}</p>
              {assistantChart && (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-semibold text-slate-600">{assistantChart.title}</p>
                  <div className="h-40 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={assistantChart.rows}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey={assistantChart.category} tick={{ fontSize: 10 }} />
                        <YAxis tickFormatter={assistantChart.currency ? compactMoney : undefined} tick={{ fontSize: 10 }} width={52} />
                        <Tooltip {...reportTooltipProps} formatter={(value) => assistantChart.currency ? money.format(Number(value || 0)) : countValue(Number(value || 0))} />
                        <Bar dataKey={assistantChart.metric} fill="#2563eb" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
              {assistantResult.details && Object.entries(assistantResult.details).map(([key, result]) => {
                const records = result.records || []
                if (!records.length) return null
                const fields = Object.keys(records[0]).slice(0, 4)
                return (
                  <div key={key} className="mt-3 overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead><tr>{fields.map((field) => <th key={field} className="border-b border-slate-200 px-2 py-1.5 font-semibold text-slate-600">{field}</th>)}</tr></thead>
                      <tbody>{records.slice(0, 6).map((record, index) => <tr key={`${key}-${index}`}>{fields.map((field) => <td key={field} className="border-b border-slate-100 px-2 py-1.5 text-slate-600">{record[field] || '—'}</td>)}</tr>)}</tbody>
                    </table>
                    {result.truncated && <p className="mt-1 text-xs text-slate-400">Showing a limited set of matching records.</p>}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>
      {reportDialogOpen && (
        <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-950/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !reportGenerating) setReportDialogOpen(false) }}>
          <div role="dialog" aria-modal="true" aria-labelledby="sales-report-dialog-title" className="w-full max-w-xl rounded-xl bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
              <div>
                <h2 id="sales-report-dialog-title" className="text-xl font-semibold text-slate-900">Generate Sales Performance Report</h2>
                <p className="mt-1 text-sm text-slate-500">Choose a reporting period. The report uses authorized CRM records and compares the immediately preceding equivalent period.</p>
              </div>
              <button type="button" aria-label="Close report generator" disabled={reportGenerating} onClick={() => setReportDialogOpen(false)} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                <X className="h-5 w-5" />
              </button>
            </header>
            <form onSubmit={handleGeneratePerformanceReport} className="space-y-5 px-6 py-5">
              <label className="block text-sm font-medium text-slate-700">
                Report Type
                <select value={reportType} onChange={(event) => updateReportType(event.target.value as SalesPerformanceReportType)} className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100">
                  <option value="monthly">Monthly Report</option>
                  <option value="quarterly">Quarterly Report</option>
                  <option value="yearly">Yearly Report</option>
                  <option value="custom">Custom Date Range</option>
                </select>
              </label>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-700">
                  Report Start Date
                  <input type="date" value={reportStartDate} max={reportType === 'custom' ? reportEndDate || undefined : undefined} onChange={(event) => updateReportDate('start', event.target.value)} required className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Report End Date
                  <input type="date" value={reportEndDate} min={reportType === 'custom' ? reportStartDate || undefined : undefined} onChange={(event) => updateReportDate('end', event.target.value)} required className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                </label>
              </div>
              <p className="text-xs leading-5 text-slate-500">For monthly, quarterly and yearly reports, selecting either date sets the complete calendar period. Choose Custom Date Range to select exact start and end dates.</p>
              {reportError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{reportError}</p>}
              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button type="button" disabled={reportGenerating} onClick={() => setReportDialogOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={reportGenerating} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                  {reportGenerating ? <RefreshCw className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                  {reportGenerating ? 'Generating…' : 'Generate Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {generatedReport && (
        <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-950/65 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget && !emailSending) setGeneratedReport(null) }}>
          <div role="dialog" aria-modal="true" aria-labelledby="sales-report-preview-title" className="flex max-h-[calc(100vh-1.5rem)] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-slate-100 shadow-2xl sm:max-h-[calc(100vh-3rem)]" onMouseDown={(event) => event.stopPropagation()}>
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
              <div className="min-w-0">
                <h2 id="sales-report-preview-title" className="truncate text-lg font-semibold text-slate-900">Sales Performance Report Preview</h2>
                <p className="text-sm text-slate-500">{generatedReport.report.periodLabel} · {generatedReport.report.reportTypeLabel}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={downloadPerformanceReport} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  <Download className="h-4 w-4" /> Download PDF
                </button>
                <button type="button" onClick={openEmailDialog} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800">
                  <Mail className="h-4 w-4" /> Send Through Email
                </button>
                <button type="button" aria-label="Close report preview" onClick={() => setGeneratedReport(null)} className="rounded-md p-2 text-slate-500 hover:bg-slate-100">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </header>
            <main className="overflow-y-auto p-3 sm:p-6">
              <article className="mx-auto max-w-4xl border border-slate-200 bg-white px-5 py-8 shadow-sm sm:px-10">
                <div className="border-b border-slate-200 pb-6 text-center">
                  <p className="text-sm font-semibold tracking-wide text-blue-900">{generatedReport.report.companyName}</p>
                  <h1 className="mt-6 text-2xl font-bold tracking-wide text-slate-900">{generatedReport.report.title}</h1>
                  <p className="mt-3 text-base text-slate-700">{generatedReport.report.reportTypeLabel}</p>
                  <p className="mt-1 text-sm text-slate-600">{generatedReport.report.periodLabel}</p>
                  <p className="mt-4 text-xs text-slate-500">Report generated {new Date(generatedReport.report.generatedAt).toLocaleDateString('en-IN')}</p>
                  <p className="mt-5 text-xs font-semibold text-rose-800">{generatedReport.report.confidentiality}</p>
                </div>
                <div className="space-y-7 pt-7">
                  {generatedReport.report.sections.map((section) => (
                    <section key={section.title} className="break-inside-avoid">
                      <h2 className="border-b border-slate-200 pb-2 text-lg font-semibold text-blue-900">{section.title}</h2>
                      {section.paragraphs.map((paragraph, index) => <p key={`${section.title}-paragraph-${index}`} className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{paragraph}</p>)}
                      {section.metrics?.length ? (
                        <dl className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {section.metrics.map((item) => (
                            <div key={`${section.title}-${item.label}`} className="flex items-start justify-between gap-4 rounded-md bg-slate-50 px-3 py-2 text-sm">
                              <dt className="text-slate-600">{item.label}</dt>
                              <dd className="text-right font-semibold text-slate-900">{item.value}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : null}
                      {section.tables?.map((table) => (
                        <div key={`${section.title}-${table.title}`} className="mt-4">
                          <h3 className="mb-2 text-sm font-semibold text-slate-800">{table.title}</h3>
                          <div className="overflow-x-auto rounded-md border border-slate-200">
                            <table className="w-full min-w-[480px] border-collapse text-left text-xs">
                              <thead className="bg-slate-50 text-slate-600">
                                <tr>{table.headers.map((header) => <th key={header} className="px-3 py-2 font-semibold">{header}</th>)}</tr>
                              </thead>
                              <tbody>
                                {table.rows.map((row, rowIndex) => (
                                  <tr key={`${table.title}-${rowIndex}`} className="border-t border-slate-100">
                                    {row.map((cell, cellIndex) => <td key={`${table.title}-${rowIndex}-${cellIndex}`} className="px-3 py-2 text-slate-700">{cell}</td>)}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ))}
                    </section>
                  ))}
                </div>
              </article>
            </main>
            <footer className="border-t border-slate-200 bg-white px-4 py-3 text-right text-xs text-slate-500 sm:px-6">
              {generatedReport.report.companyName} · {generatedReport.report.confidentiality}
            </footer>
          </div>
        </div>
      )}
      {emailDialogOpen && generatedReport && (
        <div className="fixed inset-0 z-[10060] flex items-center justify-center bg-slate-950/65 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !emailSending) setEmailDialogOpen(false) }}>
          <div role="dialog" aria-modal="true" aria-labelledby="sales-report-email-title" className="flex max-h-[calc(100vh-2rem)] min-h-0 w-full max-w-xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
            <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
              <div>
                <h2 id="sales-report-email-title" className="text-xl font-semibold text-slate-900">Send Through Email</h2>
                <p className="mt-1 text-sm text-slate-500">The generated PDF preview will be attached to this email.</p>
              </div>
              <button type="button" aria-label="Close email form" disabled={emailSending} onClick={() => setEmailDialogOpen(false)} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                <X className="h-5 w-5" />
              </button>
            </header>
            <form onSubmit={handleSendPerformanceReport} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <label className="block text-sm font-medium text-slate-700">
                  Recipient Email Address
                  <input type="email" required value={emailAddress} onChange={(event) => { setEmailAddress(event.target.value); setEmailStatusResult(null); setEmailError('') }} maxLength={254} autoComplete="email" className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Email Subject
                  <input type="text" required value={emailSubject} onChange={(event) => setEmailSubject(event.target.value)} maxLength={200} className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Email Message
                  <textarea required value={emailMessage} onChange={(event) => setEmailMessage(event.target.value)} maxLength={10000} rows={9} className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-5 text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                </label>
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <FileText className="h-4 w-4 shrink-0 text-blue-700" />
                  <span className="truncate">{generatedReport.filename}</span>
                  <span className="ml-auto shrink-0">PDF attachment</span>
                </div>
                {emailStatusResult && (
                  <div role="status" className={`rounded-lg border px-3 py-2 text-sm ${emailStatusStyle}`}>
                    <p className="font-semibold">{emailStatusLabel}</p>
                    <p className="mt-1">{emailStatusResult.message}</p>
                    {emailStatusResult.messageId && <p className="mt-1 break-all text-xs">Message ID: {emailStatusResult.messageId}</p>}
                    {emailStatusResult.providerResponse && <p className="mt-1 break-words text-xs">Provider response: {emailStatusResult.providerResponse}</p>}
                  </div>
                )}
                {emailError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{emailError}</p>}
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-slate-100 bg-white px-6 py-4">
                {(emailStatusNeedsCheck || emailStatusResult?.status === 'not_found') && (
                  <button type="button" disabled={emailSending || emailStatusChecking || !emailAddress.trim()} onClick={handleCheckEmailStatus} className="inline-flex items-center gap-2 rounded-lg border border-blue-200 px-4 py-2.5 text-sm font-medium text-blue-800 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50">
                    {emailStatusChecking ? <RefreshCw className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    {emailStatusChecking ? 'Checking…' : 'Check Status'}
                  </button>
                )}
                <button type="button" disabled={emailSending || emailStatusChecking} onClick={() => setEmailDialogOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={emailSending || emailStatusChecking || emailStatusNeedsCheck} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                  {emailSending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  {emailSending ? 'Sending...' : 'Send Email'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {toastMessage && <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage('')} />}
    </div>
  )
}
