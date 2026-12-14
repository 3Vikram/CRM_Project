import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Alert, Box, Button, CircularProgress, Paper, Typography } from '@mui/material'
import { ArrowBack } from '@mui/icons-material'
import { getAssetSerialHistory } from '@/hooks/useAssets'

type DeliveryChallanHistoryRecord = {
  id?: string
  _id?: string
  challanNumber?: string
  dcDate?: string | null
  customerName?: string
  opfNo?: string
  transactionType?: 'Rent' | 'Sold' | ''
  deliveryStatus?: string
  status?: string
  returnDate?: string | null
  items?: Array<{
    serialNumber?: string
    productName?: string
    productModel?: string
  }>
}

type DeliveryChallanHistoryEntry = {
  id: string
  challanNumber: string
  serialNumber: string
  dcDate?: string | null
  customerName?: string
  opfNo?: string
  transactionType?: string
  deliveryStatus?: string
  returnDate?: string | null
  productName?: string
  productModel?: string
}

const API_URL = import.meta.env.VITE_API_URL || ''

const isDeliveryChallanHistoryRecord = (record: unknown): record is DeliveryChallanHistoryRecord =>
  Boolean(
    record &&
      typeof record === 'object' &&
      'items' in record &&
      Array.isArray(record.items) &&
      record.items.every((item) => item && typeof item === 'object')
  )

const formatDate = (value?: string | null) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

const display = (value?: string | null) => value?.trim() || '—'

export default function SerialHistoryPage() {
  const { serialNumber = '' } = useParams()
  const navigate = useNavigate()
  const [history, setHistory] = useState<DeliveryChallanHistoryEntry[]>([])
  const [activeTab, setActiveTab] = useState<'rent' | 'sold'>('rent')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [returnHistoryWarning, setReturnHistoryWarning] = useState('')

  const decodedSerialNumber = serialNumber

  useEffect(() => {
    const controller = new AbortController()
    setHistory([])
    setError(null)
    setReturnHistoryWarning('')
    setLoading(true)

    const loadHistory = async () => {
      try {
        const query = new URLSearchParams({ serialNumber: decodedSerialNumber })
        const response = await fetch(`${API_URL}/api/delivery-challans?${query}`, {
          signal: controller.signal,
        })
        if (!response.ok) {
          throw new Error(`Unable to load Delivery Challan history (HTTP ${response.status}).`)
        }

        const result: unknown = await response.json()
        if (!Array.isArray(result) || !result.every(isDeliveryChallanHistoryRecord)) {
          throw new Error('The Delivery Challan history response was invalid.')
        }

        const normalizedSerialNumber = decodedSerialNumber.trim().toLocaleLowerCase()
        const entries = result.flatMap((challan: DeliveryChallanHistoryRecord, index: number) => {
          const item = challan.items?.find(
            (challanItem) => String(challanItem.serialNumber || '').trim().toLocaleLowerCase() === normalizedSerialNumber
          )
          if (!item) return []

          return [{
            id: challan.id || challan._id || `${challan.challanNumber || 'challan'}-${index}`,
            challanNumber: challan.challanNumber || '',
            serialNumber: item.serialNumber || decodedSerialNumber,
            dcDate: challan.dcDate,
            customerName: challan.customerName,
            opfNo: challan.opfNo,
            transactionType: challan.transactionType,
            deliveryStatus: challan.deliveryStatus || challan.status,
            returnDate: challan.returnDate,
            productName: item.productName,
            productModel: item.productModel,
          }]
        })

        entries.sort((left, right) => {
          const leftDate = left.dcDate ? new Date(left.dcDate).getTime() : 0
          const rightDate = right.dcDate ? new Date(right.dcDate).getTime() : 0
          return rightDate - leftDate
        })

        if (entries.some((entry) => entry.transactionType === 'Rent')) {
          try {
            const assetHistory = await getAssetSerialHistory(decodedSerialNumber)
            const rentalHistory = assetHistory.rentalHistory || []
            for (const entry of entries) {
              const matchingRental = rentalHistory.find((rental) => (
                (rental.dcNumber || rental.documentNumber) === entry.challanNumber &&
                (!entry.customerName || !rental.customerName ||
                  rental.customerName.trim().toLocaleLowerCase() === entry.customerName.trim().toLocaleLowerCase())
              ))
              if (matchingRental?.returnDate) entry.returnDate = matchingRental.returnDate
            }
          } catch (reason) {
            if (controller.signal.aborted) return
            setReturnHistoryWarning(
              reason instanceof Error
                ? `Return movement dates could not be loaded: ${reason.message}`
                : 'Return movement dates could not be loaded.'
            )
          }
        }

        if (controller.signal.aborted) return
        setHistory(entries)
      } catch (reason) {
        if (controller.signal.aborted) return
        setError(reason instanceof Error ? reason.message : 'Failed to fetch Delivery Challan history.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadHistory()
    return () => controller.abort()
  }, [decodedSerialNumber])

  const rentHistory = useMemo(
    () => history.filter((entry) => entry.transactionType === 'Rent'),
    [history]
  )
  const soldHistory = useMemo(
    () => history.filter((entry) => entry.transactionType === 'Sold'),
    [history]
  )
  const activeHistory = activeTab === 'rent' ? rentHistory : soldHistory
  const tableHeadings = activeTab === 'rent'
    ? ['DC Number', 'DC Date', 'Customer Name', 'OPF Number', 'Serial Number', 'Product Name', 'Product Model', 'Delivery Status', 'Return Date']
    : ['DC Number', 'DC Date', 'Customer Name', 'OPF Number', 'Serial Number', 'Product Name', 'Product Model', 'Sold Status']

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, bgcolor: '#F4F6F8', minHeight: '100%', pb: 3 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ color: '#06283D', fontWeight: 800 }}>
            Serial Number History
          </Typography>
        </Box>
        <Button
          variant="outlined"
          startIcon={<ArrowBack />}
          onClick={() => navigate('/inventory/dc-register')}
          sx={{
            borderColor: '#B8C9D6',
            color: '#06283D',
            fontWeight: 700,
            textTransform: 'none',
            '&:hover': { borderColor: '#06283D', bgcolor: '#EFF6FB' },
          }}
        >
          Back to DC Register
        </Button>
      </Box>

      <Typography sx={{ color: '#475569', fontWeight: 600, overflowWrap: 'anywhere' }}>
        Serial Number: {decodedSerialNumber}
      </Typography>

      {error && <Alert severity="error">{error}</Alert>}
      {returnHistoryWarning && activeTab === 'rent' && <Alert severity="info">{returnHistoryWarning}</Alert>}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
        <Button
        variant={activeTab === 'rent' ? 'contained' : 'outlined'}
        onClick={() => setActiveTab('rent')}
        sx={{
          textTransform: 'none',
          borderRadius: 2,
          px: 3,
          py: 1.5,
          minWidth: 160,
          bgcolor: activeTab === 'rent' ? '#06283D' : 'transparent',
          '&:hover': { bgcolor: activeTab === 'rent' ? '#041c2d' : '#EFF6FB' },
        }}
        >
        Rent DC History ({rentHistory.length})
        </Button>
        <Button
        variant={activeTab === 'sold' ? 'contained' : 'outlined'}
        onClick={() => setActiveTab('sold')}
        sx={{
          textTransform: 'none',
          borderRadius: 2,
          px: 3,
          py: 1.5,
          minWidth: 160,
          bgcolor: activeTab === 'sold' ? '#06283D' : 'transparent',
          '&:hover': { bgcolor: activeTab === 'sold' ? '#041c2d' : '#EFF6FB' },
        }}
        >
        Sold History ({soldHistory.length})
        </Button>
      </Box>

      <Paper elevation={0} sx={{ border: '1px solid #DDE4EA', borderRadius: 3, overflow: 'hidden', bgcolor: '#fff' }}>
        {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress sx={{ color: '#06283D' }} />
        </Box>
        ) : error ? (
        <Box sx={{ p: 3 }}>
          <Typography sx={{ color: '#475569' }}>Unable to display history.</Typography>
        </Box>
        ) : activeHistory.length === 0 ? (
        <Box sx={{ p: 4, textAlign: 'center' }}>
          <Typography sx={{ color: '#475569', fontWeight: 600 }}>
            No {activeTab === 'rent' ? 'Rent DC' : 'Sold'} history found for this serial number.
          </Typography>
        </Box>
        ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <Box component="table" sx={{ width: '100%', minWidth: activeTab === 'rent' ? 1100 : 1000, borderCollapse: 'collapse' }}>
            <Box component="thead" sx={{ bgcolor: '#06283D' }}>
              <Box component="tr">
                {tableHeadings.map((heading) => (
                  <Box
                    component="th"
                    key={heading}
                    sx={{ p: 1.5, textAlign: 'left', fontSize: 11, color: '#fff', textTransform: 'uppercase', whiteSpace: 'nowrap' }}
                  >
                    {heading}
                  </Box>
                ))}
              </Box>
            </Box>
            <Box component="tbody">
              {activeHistory.map((entry) => (
                <Box component="tr" key={entry.id} sx={{ borderTop: '1px solid #E2E8F0', '&:hover': { bgcolor: '#F8FAFC' } }}>
                  <Box component="td" sx={{ p: 1.5, fontSize: 13, fontWeight: 700, color: '#06283D', whiteSpace: 'nowrap' }}>
                    {display(entry.challanNumber)}
                  </Box>
                  <Box component="td" sx={{ p: 1.5, fontSize: 13, whiteSpace: 'nowrap' }}>{formatDate(entry.dcDate)}</Box>
                  <Box component="td" sx={{ p: 1.5, fontSize: 13 }}>{display(entry.customerName)}</Box>
                  <Box component="td" sx={{ p: 1.5, fontSize: 13, whiteSpace: 'nowrap' }}>{display(entry.opfNo)}</Box>
                  <Box component="td" sx={{ p: 1.5, fontSize: 13, whiteSpace: 'nowrap' }}>{display(entry.serialNumber)}</Box>
                  <Box component="td" sx={{ p: 1.5, fontSize: 13 }}>{display(entry.productName)}</Box>
                  <Box component="td" sx={{ p: 1.5, fontSize: 13, whiteSpace: 'nowrap' }}>{display(entry.productModel)}</Box>
                  <Box component="td" sx={{ p: 1.5, fontSize: 13, whiteSpace: 'nowrap' }}>{display(entry.deliveryStatus)}</Box>
                  {activeTab === 'rent' && (
                    <Box component="td" sx={{ p: 1.5, fontSize: 13, whiteSpace: 'nowrap' }}>
                      {formatDate(entry.returnDate)}
                    </Box>
                  )}
                </Box>
              ))}
            </Box>
          </Box>
        </Box>
        )}
      </Paper>
    </Box>
  )
}
