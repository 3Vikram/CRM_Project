import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Eye, LoaderCircle } from 'lucide-react'
import DeliveryChallanPreview, { type DeliveryChallanDocument } from '../DeliveryChallanPreview'

const API_URL = import.meta.env.VITE_API_URL || ''

type DCHistoryChallan = DeliveryChallanDocument & {
  dcDate?: string
  createdAt?: string
  deliveryStatus?: string
  status?: string
}

type DCHistoryRow = {
  challan: DCHistoryChallan
  item: NonNullable<DCHistoryChallan['items']>[number]
}

const formatDate = (value?: string) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export default function DCHistoryPage() {
  const { serialNumber = '' } = useParams()
  const navigate = useNavigate()
  const normalizedSerial = serialNumber.trim()
  const [rows, setRows] = useState<DCHistoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [previewChallan, setPreviewChallan] = useState<DeliveryChallanDocument | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setRows([])
    setError('')
    setLoading(true)

    const loadHistory = async () => {
      try {
        const challans: DCHistoryChallan[] = []
        let page = 1
        let totalPages = 1

        do {
          const query = new URLSearchParams({
            serialNumber: normalizedSerial,
            page: String(page),
            limit: '100',
          })
          const response = await fetch(`${API_URL}/api/delivery-challans?${query}`, {
            signal: controller.signal,
          })
          const result = await response.json().catch(() => ({})) as {
            data?: DCHistoryChallan[]
            pagination?: { totalPages?: number }
            error?: string
          }
          if (!response.ok) throw new Error(result.error || 'Unable to load Delivery Challan history.')
          if (!Array.isArray(result.data)) throw new Error('The Delivery Challan API returned an invalid response.')

          challans.push(...result.data)
          totalPages = Math.max(1, Number(result.pagination?.totalPages) || 1)
          page += 1
        } while (page <= totalPages)

        const serialKey = normalizedSerial.toLocaleLowerCase()
        const historyRows = challans.flatMap((challan) => {
          const item = (challan.items || []).find(
            (entry) => entry.serialNumber?.trim().toLocaleLowerCase() === serialKey
          )
          return item ? [{ challan, item }] : []
        }).sort((left, right) => {
          const leftDate = new Date(left.challan.dcDate || left.challan.createdAt || '').getTime()
          const rightDate = new Date(right.challan.dcDate || right.challan.createdAt || '').getTime()
          return (Number.isNaN(rightDate) ? 0 : rightDate) - (Number.isNaN(leftDate) ? 0 : leftDate)
        })

        if (!controller.signal.aborted) setRows(historyRows)
      } catch (reason) {
        if (controller.signal.aborted) return
        setError(reason instanceof Error ? reason.message : 'Unable to load Delivery Challan history.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    if (normalizedSerial) {
      void loadHistory()
    } else {
      setLoading(false)
      setError('A serial number is required to view Delivery Challan history.')
    }

    return () => controller.abort()
  }, [normalizedSerial])

  const openPreview = async (challanId: string) => {
    setPreviewLoading(true)
    setError('')
    try {
      const response = await fetch(`${API_URL}/api/delivery-challans/${encodeURIComponent(challanId)}`)
      const result = await response.json().catch(() => ({})) as DeliveryChallanDocument & {
        _id?: string
        error?: string
      }
      if (!response.ok) throw new Error(result.error || 'Unable to load the Delivery Challan document.')
      setPreviewChallan({
        ...result,
        id: String(result.id || result._id || challanId),
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load the Delivery Challan document.')
    } finally {
      setPreviewLoading(false)
    }
  }

  if (previewChallan) {
    return (
      <DeliveryChallanPreview
        challan={previewChallan}
        onBack={() => setPreviewChallan(null)}
      />
    )
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="mb-2 text-4xl font-serif font-bold text-gray-900">DC History</h1>
          <p className="text-sm font-medium text-gray-600">Delivery Challan records for serial number {normalizedSerial}</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/inventory/dc-register')}
          className="inline-flex items-center gap-2 rounded-xl border border-[#B8C9D6] bg-white px-4 py-2.5 text-sm font-semibold text-[#06283D] transition hover:bg-[#EFF6FB]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to DC Register
        </button>
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-[#E7E3DA] bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-[1100px] w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#0B1F33] bg-[#0B1F33]">
                {['DC Number', 'DC Date', 'Customer', 'OPF Number', 'Transaction', 'Asset Model', 'Serial Number', 'Delivery Status', 'DC Document'].map((heading) => (
                  <th key={heading} className="whitespace-nowrap px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-white">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td className="px-4 py-8 text-center text-sm text-gray-500" colSpan={9}>
                    <span className="inline-flex items-center gap-2">
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                      Loading DC history...
                    </span>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td className="px-4 py-8 text-center text-sm text-gray-500" colSpan={9}>
                    No Delivery Challan history found for this serial number.
                  </td>
                </tr>
              ) : rows.map(({ challan, item }) => (
                <tr key={challan.id} className="border-b border-[#F3EFE8] last:border-b-0 hover:bg-[#FAF8F4]">
                  <td className="whitespace-nowrap px-3 py-2 text-[13px] font-semibold text-[#06283D]">{challan.challanNumber || '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-[13px] text-gray-700">{formatDate(challan.dcDate || challan.createdAt)}</td>
                  <td className="px-3 py-2 text-[13px] text-gray-700">{challan.customerName || challan.customer?.name || '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-[13px] text-gray-700">{challan.opfNo || '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-[13px] text-gray-700">{challan.transactionType || '—'}</td>
                  <td className="px-3 py-2 text-[13px] text-gray-700">{item.productModel || '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-[13px] text-gray-700">{item.serialNumber || normalizedSerial}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-[13px] text-gray-700">{challan.deliveryStatus || challan.status || '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <button
                      type="button"
                      disabled={previewLoading}
                      onClick={() => void openPreview(challan.id)}
                      className="inline-flex items-center gap-1 rounded-md bg-[#06283D] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B1F33] disabled:opacity-60"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View / Download
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
