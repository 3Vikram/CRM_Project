import axios from 'axios'
import { getAuthHeaders } from './apiAuth'

export type AnalyticsPeriod =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'half-yearly'
  | 'yearly'
  | 'custom'

export interface AnalyticsFilters {
  period: AnalyticsPeriod
  startDate?: string
  endDate?: string
}

export interface AnalyticsRow {
  label?: string
  stage?: string
  status?: string
  type?: string
  accountType?: string
  source?: string
  employee?: string
  customer?: string
  product?: string
  revenue?: number
  margin?: number
  count?: number
  deals?: number
  quantity?: number
  quotations?: number
  leadsAssigned?: number
  leadsConverted?: number
  activitiesCompleted?: number
}

export interface SalesAnalytics {
  companyName: string
  periodLabel: string
  generatedAt: string
  kpis: {
    totalRevenue: number
    totalQuotations: number
    customers: number
    totalLeads: number
    convertedLeads: number
    pendingFollowUps: number
    totalMargin: number
    activities: number
    orders: number
  }
  changes: {
    totalRevenue: number | null
    totalQuotations: number | null
    customers: number | null
    opportunities: number | null
    convertedLeads: number | null
    pendingFollowUps: number | null
  }
  charts: {
    revenueTrend: AnalyticsRow[]
    monthlyRevenue: AnalyticsRow[]
    revenueMarginByMonth: AnalyticsRow[]
    funnel: AnalyticsRow[]
    leadConversion: AnalyticsRow[]
    leadStatus: AnalyticsRow[]
    leadSources: AnalyticsRow[]
    customerRevenue: AnalyticsRow[]
    customerAcquisition: AnalyticsRow[]
    customerDistribution: AnalyticsRow[]
    customerStatus: AnalyticsRow[]
    quotationsByCustomer: AnalyticsRow[]
    employeeRevenue: AnalyticsRow[]
    employeePerformance: AnalyticsRow[]
    leadsAssignedByEmployee: AnalyticsRow[]
    leadsConvertedByEmployee: AnalyticsRow[]
    completedActivitiesByEmployee: AnalyticsRow[]
    productRevenue: AnalyticsRow[]
    productQuantities: AnalyticsRow[]
    productQuotationCounts: AnalyticsRow[]
    activityTrend: AnalyticsRow[]
    activityByType: AnalyticsRow[]
    activityCompletion: AnalyticsRow[]
    activityByStatus: AnalyticsRow[]
    followUpOverdue: AnalyticsRow[]
  }
  breakdown: {
    revenue: Array<{
      employee: string
      customer: string
      product: string
      revenue: number
      margin: number
      date: string
    }>
    employees: AnalyticsRow[]
    customers: AnalyticsRow[]
    products: AnalyticsRow[]
  }
}

export type SalesPerformanceReportType = 'monthly' | 'quarterly' | 'yearly' | 'custom'

export interface SalesPerformanceReportSection {
  title: string
  paragraphs: string[]
  metrics?: Array<{ label: string; value: string }>
  tables?: Array<{ title: string; headers: string[]; rows: string[][] }>
}

export interface SalesPerformanceReport {
  companyName: string
  title: string
  reportType: SalesPerformanceReportType
  reportTypeLabel: string
  startDate: string
  endDate: string
  periodLabel: string
  comparisonLabel: string
  generatedAt: string
  confidentiality: string
  sections: SalesPerformanceReportSection[]
}

export interface GeneratedSalesPerformanceReport {
  report: SalesPerformanceReport
  reportId: string
  pdfBase64: string
  pdfToken: string
  filename: string
  expiresAt: number
}

export type SalesPerformanceEmailStatus = 'processing' | 'accepted' | 'failed' | 'unknown' | 'not_found'

export interface SalesPerformanceEmailResult {
  status: SalesPerformanceEmailStatus
  message: string
  messageId?: string
  providerResponse?: string
}

export type AssistantIntent = 'greeting' | 'issue' | 'chat' | 'crm'
export type AssistantChartKey = 'revenueTrend' | 'customers' | 'quotations' | 'employees' | 'funnel' | 'products' | 'activities'
export type AssistantTable = { title: string; columns: string[]; rows: string[][] }
export type AssistantHistoryMessage = { role: 'user' | 'assistant'; content: string }

export interface AssistantResult {
  answer: string
  chartKey: AssistantChartKey | null
  table: AssistantTable | null
  intent?: AssistantIntent
  generatedAt: string
  details?: Record<string, { records?: Array<Record<string, string>>; truncated?: boolean }>
}

const queryParams = (filters: AnalyticsFilters) => ({
  period: filters.period,
  ...(filters.period === 'custom' ? { startDate: filters.startDate, endDate: filters.endDate } : {}),
})

const getErrorMessage = (error: unknown, fallback: string) => {
  if (axios.isAxiosError(error)) {
    return error.response?.data?.message || fallback
  }
  if (error instanceof Error) return error.message
  return fallback
}

const parsePerformanceEmailResult = (data: unknown): SalesPerformanceEmailResult | null => {
  if (!data || typeof data !== 'object') return null
  const result = data as Record<string, unknown>
  const statuses: SalesPerformanceEmailStatus[] = ['processing', 'accepted', 'failed', 'unknown', 'not_found']
  if (!statuses.includes(result.status as SalesPerformanceEmailStatus) || typeof result.message !== 'string') return null
  return {
    status: result.status as SalesPerformanceEmailStatus,
    message: result.message,
    ...(typeof result.messageId === 'string' ? { messageId: result.messageId } : {}),
    ...(typeof result.providerResponse === 'string' ? { providerResponse: result.providerResponse } : {}),
  }
}

export const salesAnalyticsApi = {
  async getAnalytics(filters: AnalyticsFilters): Promise<SalesAnalytics> {
    try {
      const response = await axios.get('/api/reports/analytics', {
        headers: getAuthHeaders(),
        params: queryParams(filters),
      })
      if (!response.data?.success || !response.data?.data) {
        throw new Error(response.data?.message || 'Unable to load Sales analytics.')
      }
      return response.data.data as SalesAnalytics
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Unable to load Sales analytics.'))
    }
  },

  async exportExcel(filters: AnalyticsFilters): Promise<Blob> {
    try {
      const response = await axios.get('/api/reports/analytics/export.xlsx', {
        headers: getAuthHeaders(),
        params: queryParams(filters),
        responseType: 'blob',
      })
      return response.data as Blob
    } catch (error) {
      let message = 'Unable to export the Sales report.'
      if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
        try {
          const payload = JSON.parse(await error.response.data.text())
          message = payload.message || message
        } catch {
          message = getErrorMessage(error, message)
        }
      } else {
        message = getErrorMessage(error, message)
      }
      throw new Error(message)
    }
  },

  async generatePerformanceReport(payload: {
    reportType: SalesPerformanceReportType
    startDate: string
    endDate: string
  }): Promise<GeneratedSalesPerformanceReport> {
    try {
      const response = await axios.post('/api/reports/sales-performance/generate', payload, {
        headers: getAuthHeaders(),
        timeout: 120000,
      })
      if (!response.data?.success || !response.data?.data?.report || !response.data?.data?.pdfBase64) {
        throw new Error(response.data?.message || 'Unable to generate the Sales Performance Report.')
      }
      return response.data.data as GeneratedSalesPerformanceReport
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Unable to generate the Sales Performance Report.'))
    }
  },

  async downloadPerformanceReport(payload: {
    reportType: SalesPerformanceReportType
    startDate: string
    endDate: string
  }): Promise<{ file: Blob; filename: string }> {
    try {
      const response = await axios.post<Blob>('/api/reports/sales-performance/generate', payload, {
        headers: { ...getAuthHeaders(), Accept: 'application/pdf' },
        responseType: 'blob',
        timeout: 120000,
      })
      const contentType = String(response.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
      if (contentType !== 'application/pdf') {
        throw new Error('The report service did not return a PDF.')
      }

      const disposition = String(response.headers['content-disposition'] || '')
      const filename = /filename="?([^";]+)"?/i.exec(disposition)?.[1]
      if (!filename) throw new Error('The report service did not provide a PDF filename.')
      return { file: response.data, filename }
    } catch (error) {
      let message = 'Unable to generate the Sales Performance Report.'
      if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
        try {
          const payload = JSON.parse(await error.response.data.text())
          message = payload.message || message
        } catch {
          message = getErrorMessage(error, message)
        }
      } else {
        message = getErrorMessage(error, message)
      }
      throw new Error(message)
    }
  },

  async emailPerformanceReport(payload: {
    reportId: string
    pdfBase64: string
    pdfToken: string
    filename: string
    recipient: string
    subject: string
    message: string
  }): Promise<SalesPerformanceEmailResult> {
    try {
      const response = await axios.post('/api/reports/sales-performance/email', payload, {
        headers: getAuthHeaders(),
        timeout: 60000,
      })
      const result = parsePerformanceEmailResult(response.data)
      if (!result) throw new Error(response.data?.message || 'Unable to determine the email delivery status.')
      return result
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const result = parsePerformanceEmailResult(error.response?.data)
        if (result) return result
        const status = error.response?.status
        if (status && status >= 400 && status < 500 && ![408, 409, 425, 429].includes(status)) {
          return {
            status: 'failed',
            message: getErrorMessage(error, 'The email request was rejected before delivery.'),
          }
        }
      }
      if (axios.isAxiosError(error) && ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code || '')) {
        return {
          status: 'unknown',
          message: 'The email request timed out. Delivery status is unknown; check the recipient inbox before retrying this report to avoid a duplicate email.',
        }
      }
      if (axios.isAxiosError(error) && !error.response) {
        return {
          status: 'unknown',
          message: 'The email service connection was interrupted. Delivery status is unknown; check the recipient inbox before retrying this report to avoid a duplicate email.',
        }
      }
      throw new Error(getErrorMessage(error, 'Unable to send the Sales Performance Report.'))
    }
  },

  async getPerformanceEmailStatus(payload: {
    reportId: string
    recipient: string
  }): Promise<SalesPerformanceEmailResult> {
    try {
      const response = await axios.get('/api/reports/sales-performance/email/status', {
        headers: getAuthHeaders(),
        params: payload,
        timeout: 20000,
      })
      const result = parsePerformanceEmailResult(response.data)
      if (!result) throw new Error(response.data?.message || 'Unable to determine the email delivery status.')
      return result
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const result = parsePerformanceEmailResult(error.response?.data)
        if (result) return result
        if (!error.response) {
          return {
            status: 'unknown',
            message: 'The email status could not be refreshed because the server connection is unavailable.',
          }
        }
      }
      throw new Error(getErrorMessage(error, 'Unable to check the Sales Performance email status.'))
    }
  },

  async askAssistant(
    question: string,
    filters: AnalyticsFilters,
    history: AssistantHistoryMessage[] = [],
  ): Promise<AssistantResult> {
    try {
      const response = await axios.post(
        '/api/reports/analytics/assistant',
        { question, filters: queryParams(filters), history },
        { headers: getAuthHeaders(), timeout: 270000 },
      )
      if (!response.data?.success || !response.data?.data?.answer) {
        throw new Error(response.data?.message || 'The Sales AI assistant could not answer this question.')
      }
      return response.data.data as AssistantResult
    } catch (error) {
      throw new Error(getErrorMessage(error, 'The Sales AI assistant could not answer this question.'))
    }
  },

  async reportAssistantIssue(payload: {
    message: string
    page: string
    recentMessages: AssistantHistoryMessage[]
  }): Promise<string> {
    try {
      const response = await axios.post(
        '/api/reports/analytics/assistant/report-issue',
        payload,
        { headers: getAuthHeaders(), timeout: 270000 },
      )
      if (!response.data?.success || typeof response.data?.message !== 'string') {
        throw new Error(response.data?.message || 'Unable to send the report right now. Please try again later.')
      }
      return response.data.message
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Unable to send the report right now. Please try again later.'))
    }
  },
}
