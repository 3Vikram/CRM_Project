import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Alert, Box, Button, Chip, CircularProgress, Divider, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material'
import { ArrowBack } from '@mui/icons-material'
import { formatCurrency } from '@/lib/utils'
import { getAssetSerialHistory, type AssetSerialHistoryResponse } from '@/hooks/useAssets'
import {
  calculateInterestAmount,
  calculateInterestRate,
  calculateTaxBenefit,
  calculateTotalRentalMonths,
  calculateTotalRentalRevenue,
  type DepreciationEntry,
  type ProfitSummary,
} from '@/lib/profitSummary'

const formatDate = (value?: string | null) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

const display = (value?: string | number | null) =>
  value === null || value === undefined || String(value).trim() === '' ? '—' : String(value)

const roundAmount = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

const calculateSerialHistoryDepreciation = (
  data: AssetSerialHistoryResponse,
  asOf = new Date(),
): DepreciationEntry[] => {
  const price = Number(data.asset.purchasePrice || 0)
  const invoiceDate = data.asset.purchaseDate ? new Date(data.asset.purchaseDate) : null
  if (!invoiceDate || Number.isNaN(invoiceDate.getTime()) || !Number.isFinite(price) || price <= 0) return []

  const status = data.asset.status.trim().toLowerCase().replace(/[\s_-]/g, '')
  const isSoldOut = status === 'sold' || status === 'soldout'
  const saleDate = data.finalSale?.saleDate ? new Date(data.finalSale.saleDate) : null
  const saleFinancialYearStart = saleDate && !Number.isNaN(saleDate.getTime()) && saleDate <= asOf
    ? (saleDate.getMonth() >= 3 ? saleDate.getFullYear() : saleDate.getFullYear() - 1)
    : null
  const initialFinancialYear = invoiceDate.getMonth() >= 3
    ? invoiceDate.getFullYear()
    : invoiceDate.getFullYear() - 1
  const getFinancialYearLabel = (yearStart: number) => `${yearStart}-${String(yearStart + 1).slice(-2)}`
  const entries: DepreciationEntry[] = []
  const initialRate = invoiceDate.getMonth() >= 3 && invoiceDate.getMonth() <= 8 ? 0.4 : 0.2
  const initialDepreciation = roundAmount(price * initialRate)
  let remainingValue = roundAmount(price - initialDepreciation)

  const initialValueIsDepreciable = !isSoldOut
    && (saleFinancialYearStart === null || initialFinancialYear < saleFinancialYearStart)
  entries.push({
    year: getFinancialYearLabel(initialFinancialYear),
    value: initialValueIsDepreciable ? initialDepreciation : 0,
    taxBenefit: initialValueIsDepreciable ? roundAmount(initialDepreciation * 0.25) : 0,
  })

  for (let year = invoiceDate.getFullYear(); year <= asOf.getFullYear(); year += 1) {
    const aprilFirst = new Date(year, 3, 1)
    if (aprilFirst <= invoiceDate || aprilFirst > asOf) continue

    const yearIsDepreciable = !isSoldOut
      && (saleFinancialYearStart === null || year < saleFinancialYearStart)
    const value = yearIsDepreciable ? roundAmount(remainingValue * 0.4) : 0
    if (yearIsDepreciable) remainingValue = roundAmount(remainingValue - value)
    entries.push({
      year: getFinancialYearLabel(year),
      value,
      taxBenefit: roundAmount(value * 0.25),
    })
  }

  return entries
}

export default function SerialHistoryPage() {
  const { serialNumber = '' } = useParams()
  const [searchParams] = useSearchParams()
  const assetId = searchParams.get('assetId') || ''
  const navigate = useNavigate()
  const [historyData, setHistoryData] = useState<AssetSerialHistoryResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const decodedSerialNumber = serialNumber

  useEffect(() => {
    let active = true
    setHistoryData(null)
    setError(null)
    setLoading(true)

    const loadHistory = async () => {
      try {
        const data = await getAssetSerialHistory(decodedSerialNumber, assetId || undefined)
        if (assetId && data.asset.id !== assetId) {
          throw new Error('The history response did not match the selected asset.')
        }
        if (active) setHistoryData(data)
      } catch (reason) {
        if (!active) return
        setError(reason instanceof Error ? reason.message : 'Failed to fetch asset history.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadHistory()
    return () => {
      active = false
    }
  }, [assetId, decodedSerialNumber])

  const rentalCycles = useMemo(
    () => [...(historyData?.rentalHistory || [])].sort((left, right) => {
      const leftDate = new Date(left.rentStartDate || left.date || '').getTime()
      const rightDate = new Date(right.rentStartDate || right.date || '').getTime()
      return (Number.isNaN(rightDate) ? 0 : rightDate) - (Number.isNaN(leftDate) ? 0 : leftDate)
    }),
    [historyData]
  )

  const profitSummary = useMemo<ProfitSummary | null>(() => {
    if (!historyData) return null

    const price = Number(historyData.asset.purchasePrice || 0)
    const totalRentalMonths = calculateTotalRentalMonths(historyData)
    const totalRentalRevenue = calculateTotalRentalRevenue(historyData)
    const interestRate = calculateInterestRate(totalRentalMonths)
    const interestAmount = calculateInterestAmount(price, totalRentalMonths)
    const depreciation = calculateSerialHistoryDepreciation(historyData)
    const totalTaxBenefit = calculateTaxBenefit(depreciation)
    const soldValue = Number(historyData.finalSale?.saleAmount || 0)

    return {
      price,
      totalRentalRevenue,
      totalRentalMonths,
      interestRate,
      interestAmount,
      depreciation,
      totalTaxBenefit,
      soldValue,
      profit: roundAmount(totalRentalRevenue + totalTaxBenefit + soldValue - price - interestAmount),
    }
  }, [historyData])
  const depreciationRows = useMemo(() => {
    if (!profitSummary) return []
    let openingBookValue = profitSummary.price
    let accumulatedDepreciation = 0
    return profitSummary.depreciation.map((entry) => {
      const depreciationAmount = Number(entry.value || 0)
      accumulatedDepreciation = roundAmount(accumulatedDepreciation + depreciationAmount)
      const row = {
        ...entry,
        openingBookValue,
        depreciationAmount,
        accumulatedDepreciation,
        closingBookValue: roundAmount(openingBookValue - depreciationAmount),
      }
      openingBookValue = row.closingBookValue
      return row
    })
  }, [profitSummary])
  const profitPercentage = profitSummary
    ? profitSummary.price === 0
      ? 0
      : (profitSummary.profit / profitSummary.price) * 100
    : 0
  const profitStatus = profitSummary
    ? profitSummary.profit > 0
      ? 'PROFIT'
      : profitSummary.profit < 0
        ? 'LOSS'
        : 'BREAK-EVEN'
    : 'BREAK-EVEN'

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
        {historyData?.asset.assetId ? ` · Asset ID: ${historyData.asset.assetId}` : ''}
      </Typography>

      {error && <Alert severity="error">{error}</Alert>}

      <Box>
        <Typography variant="h5" sx={{ color: '#06283D', fontWeight: 800, mb: 1.5 }}>
          Rental Lifecycle
        </Typography>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress sx={{ color: '#06283D' }} />
          </Box>
        ) : rentalCycles.length === 0 ? (
          <Paper elevation={0} sx={{ border: '1px solid #DDE4EA', borderRadius: 3, p: 4, bgcolor: '#fff', textAlign: 'center' }}>
            <Typography sx={{ color: '#475569', fontWeight: 600 }}>No rental cycles found for this asset.</Typography>
          </Paper>
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
            {rentalCycles.map((cycle, index) => {
              const isReturned = cycle.status === 'RETURNED'
              return (
                <Paper key={cycle.id} elevation={0} sx={{ borderRadius: 3, border: '1px solid #CBD5E1', overflow: 'hidden', bgcolor: '#fff' }}>
                  <Box sx={{ px: 2, py: 1.5, bgcolor: '#06283D', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                    <Typography variant="caption" sx={{ fontWeight: 800, letterSpacing: '.06em' }}>
                      CYCLE #{cycle.cycleNumber ?? index + 1}
                    </Typography>
                    <Chip
                      label={cycle.status}
                      size="small"
                      sx={{
                        bgcolor: isReturned ? '#C5E1A5' : '#FFB74D',
                        color: '#000',
                        fontWeight: 800,
                        fontSize: 10,
                      }}
                    />
                  </Box>
                  <Box sx={{ p: 2, display: 'grid', gap: 1.25 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                      <Typography sx={{ fontSize: 11, color: '#64748B', fontWeight: 800, textTransform: 'uppercase' }}>Date</Typography>
                      <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#334155' }}>{formatDate(cycle.date)}</Typography>
                    </Box>
                    <Divider />
                    <RentalCycleField label="Customer Name">{display(cycle.customerName)}</RentalCycleField>
                    <RentalCycleField label="Document / DC Number">{display(cycle.dcNumber || cycle.documentNumber)}</RentalCycleField>
                    <RentalCycleField label="Rent Start Date">{formatDate(cycle.rentStartDate)}</RentalCycleField>
                    <RentalCycleField label="Rent End Date">
                      {cycle.status === 'RENTED'
                        ? <Typography component="span" sx={{ color: '#E74C3C', fontWeight: 700 }}>CURRENTLY RENTED</Typography>
                        : formatDate(cycle.rentEndDate)}
                    </RentalCycleField>
                    <Divider />
                    <RentalCycleField label="Monthly Rental Price">{formatCurrency(cycle.monthlyRentalPrice)}</RentalCycleField>
                    <RentalCycleField label="Total Duration">{display(cycle.totalMonths)} months</RentalCycleField>
                    <RentalCycleField label="Total Rental Revenue">{formatCurrency(cycle.rentalRevenue)}</RentalCycleField>
                    <Divider />
                    <RentalCycleField label="Remarks">{display(cycle.remarks)}</RentalCycleField>
                  </Box>
                </Paper>
              )
            })}
          </Box>
        )}
      </Box>

      {profitSummary && (
        <Paper elevation={0} sx={{ borderRadius: 4, border: '2px solid #0B63E5', bgcolor: '#F0F7FF', overflow: 'hidden' }}>
          <SectionHeader title="Profit Summary" />
          <Box sx={{ p: 3, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, minmax(0, 1fr))' }, gap: 2 }}>
            <SummaryCard label="Purchase Price / Actual Cost" value={formatCurrency(profitSummary.price)} />
            <SummaryCard label="Total Rental Revenue" value={formatCurrency(profitSummary.totalRentalRevenue)} />
            <SummaryCard label="Total Rental Duration" value={`${profitSummary.totalRentalMonths} months`} />
            <SummaryCard label="Interest Rate" value={`${profitSummary.interestRate}%`} />
            <SummaryCard label="Interest Amount" value={formatCurrency(profitSummary.interestAmount)} />
          </Box>

          <Divider sx={{ my: 2.5 }} />

          <Box sx={{ px: 3, pb: 3 }}>
            <Typography sx={{ color: '#06283D', fontWeight: 800, fontSize: 16, mb: 1.5 }}>Depreciation</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }, gap: 2, mb: 2.5 }}>
              {profitSummary.depreciation.map((entry, index) => (
                <SummaryCard key={`${entry.year}-${index}`} label={`${entry.year} Depreciation`} value={formatCurrency(entry.value)} />
              ))}
            </Box>
            <Typography sx={{ color: '#06283D', fontWeight: 800, fontSize: 16, mb: 1.5 }}>Tax Benefit</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }, gap: 2, mb: 2.5 }}>
              {profitSummary.depreciation.map((entry, index) => (
                <SummaryCard key={`tax-${entry.year}-${index}`} label={`${entry.year} Tax Benefit`} value={formatCurrency(entry.taxBenefit)} />
              ))}
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' }, gap: 2, mb: 2.5 }}>
              <SummaryCard label="Total Tax Benefit" value={formatCurrency(profitSummary.totalTaxBenefit)} />
              <SummaryCard label="Actual Sold Value" value={formatCurrency(profitSummary.soldValue)} />
            </Box>
            <Paper elevation={0} sx={{ p: 3, borderRadius: 2, bgcolor: '#E3F2FD', border: '2px solid #0B63E5', textAlign: 'center' }}>
              <Typography sx={{ color: '#0B63E5', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', mb: 0.75 }}>
                Total Lifetime Profit/Loss
              </Typography>
              <Typography sx={{ fontSize: 28, fontWeight: 900, color: '#0B63E5' }}>
                {formatCurrency(profitSummary.profit)}
              </Typography>
            </Paper>

            <Box sx={{ mt: 2.5, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
              <SummaryCard label="Profit/Loss Percentage" value={`${profitPercentage.toFixed(2)}%`} />
              <SummaryCard label="Profit/Loss Status" value={profitStatus} />
            </Box>

          </Box>
        </Paper>
      )}

      <Box>
        <Typography variant="h5" sx={{ color: '#06283D', fontWeight: 800, mb: 1.5 }}>
          Depreciation History
        </Typography>
        <Paper elevation={0} sx={{ border: '1px solid #DDE4EA', borderRadius: 3, overflow: 'hidden', bgcolor: '#fff' }}>
          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress sx={{ color: '#06283D' }} /></Box>
          ) : depreciationRows.length === 0 ? (
            <Box sx={{ p: 4, textAlign: 'center' }}>
              <Typography sx={{ color: '#475569', fontWeight: 600 }}>No depreciation history is available for this asset.</Typography>
            </Box>
          ) : (
            <TableContainer sx={{ overflowX: 'auto' }}>
              <Table size="small" sx={{ minWidth: 1000 }}>
                <TableHead>
                  <TableRow sx={{ bgcolor: '#06283D' }}>
                    {['Financial Year', 'Opening Book Value', 'Depreciation %', 'Depreciation Amount', 'Closing Book Value', 'Accumulated Depreciation'].map((heading) => (
                      <TableCell key={heading} align={heading === 'Financial Year' ? 'left' : 'right'} sx={{ color: '#fff', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                        {heading}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {depreciationRows.map((entry) => (
                    <TableRow key={entry.year}>
                      <TableCell>{entry.year}</TableCell>
                      <TableCell align="right">{formatCurrency(entry.openingBookValue)}</TableCell>
                      <TableCell align="right">{entry.depreciationAmount > 0 ? '40%' : '0%'}</TableCell>
                      <TableCell align="right">{formatCurrency(entry.depreciationAmount)}</TableCell>
                      <TableCell align="right">{formatCurrency(entry.closingBookValue)}</TableCell>
                      <TableCell align="right">{formatCurrency(entry.accumulatedDepreciation)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
      </Box>

      {profitSummary && <ProfitBreakdownGraph profitSummary={profitSummary} />}
    </Box>
  )
}

function SectionHeader({ title }: { title: string }) {
  return (
    <Box sx={{ px: 3, py: 2.5, borderBottom: '1px solid #E2E8F0', bgcolor: '#EFF6FB' }}>
      <Typography variant="h6" sx={{ fontWeight: 800, color: '#06283D' }}>
        {title}
      </Typography>
    </Box>
  )
}

function RentalCycleField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(105px, 0.9fr) minmax(0, 1.1fr)', gap: 1, alignItems: 'start' }}>
      <Typography sx={{ color: '#64748B', fontSize: 11, fontWeight: 800, textTransform: 'uppercase' }}>
        {label}
      </Typography>
      <Typography component="div" sx={{ color: '#334155', fontSize: 13, fontWeight: 700, textAlign: 'right', overflowWrap: 'anywhere' }}>
        {children}
      </Typography>
    </Box>
  )
}

function ProfitBreakdownGraph({ profitSummary }: { profitSummary: ProfitSummary }) {
  const waterfallBars = [
    { label: 'Rental Revenue', value: profitSummary.totalRentalRevenue, color: '#16A34A' },
    { label: 'Tax Benefit', value: profitSummary.totalTaxBenefit, color: '#16A34A' },
    { label: 'Sold Value', value: profitSummary.soldValue, color: '#16A34A' },
    { label: 'Purchase Price', value: -profitSummary.price, color: '#DC2626' },
    { label: 'Interest Amount', value: -profitSummary.interestAmount, color: '#DC2626' },
    { label: 'Final Profit', value: profitSummary.profit, color: '#2563EB' },
  ]

  const chartMax = Math.max(
    Math.abs(profitSummary.totalRentalRevenue),
    Math.abs(profitSummary.totalTaxBenefit),
    Math.abs(profitSummary.soldValue),
    Math.abs(profitSummary.price),
    Math.abs(profitSummary.interestAmount),
    Math.abs(profitSummary.profit),
    1,
  )

  const chartWidth = 900
  const chartHeight = 360
  const padding = { top: 26, right: 28, bottom: 86, left: 28 }
  const innerHeight = chartHeight - padding.top - padding.bottom
  const zeroY = padding.top + innerHeight / 2
  const barWidth = 80
  const gap = 26
  const xStart = padding.left + 18

  let runningTotal = 0
  const mappedBars = waterfallBars.map((item, index) => {
    const start = runningTotal
    const end = runningTotal + item.value
    const x = xStart + index * (barWidth + gap)
    const startY = zeroY - (start / chartMax) * (innerHeight / 2)
    const endY = zeroY - (end / chartMax) * (innerHeight / 2)
    const y = Math.min(startY, endY)
    const height = Math.max(Math.abs(endY - startY), 10)
    const valueY = item.value >= 0 ? Math.max(y - 12, padding.top + 10) : Math.min(y + height + 18, chartHeight - 52)
    runningTotal = end

    return { ...item, x, y, height, end, valueY }
  })

  return (
    <Paper elevation={0} sx={{ mt: 2.5, p: 2.5, borderRadius: 2, border: '1px solid #E2E8F0', bgcolor: '#fff' }}>
      <Typography sx={{ color: '#06283D', fontWeight: 800, fontSize: 14, textAlign: 'center', mb: 1.5 }}>
        Profit Breakdown
      </Typography>
      <Box sx={{ width: '100%', overflow: 'visible' }}>
        <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} style={{ width: '100%', height: 360, display: 'block' }} preserveAspectRatio="xMidYMid meet">
            <line x1={padding.left} x2={chartWidth - padding.right} y1={zeroY} y2={zeroY} stroke="#94A3B8" strokeWidth="2" />

            {mappedBars.map((bar, index) => {
              const nextBar = mappedBars[index + 1]
              if (!nextBar) return null

              const connectorY = zeroY - (bar.end / chartMax) * (innerHeight / 2)
              const lineStartX = bar.x + barWidth + 6
              const lineEndX = nextBar.x - 6

              return (
                <line
                  key={`connector-${bar.label}`}
                  x1={lineStartX}
                  x2={lineEndX}
                  y1={connectorY}
                  y2={connectorY}
                  stroke="#94A3B8"
                  strokeWidth="2"
                  strokeDasharray="5 5"
                />
              )
            })}

            {mappedBars.map((bar) => (
              <g key={bar.label}>
                <rect
                  x={bar.x}
                  y={bar.y}
                  width={barWidth}
                  height={bar.height}
                  rx={10}
                  fill={bar.color}
                  opacity={0.96}
                />
                <text
                  x={bar.x + barWidth / 2}
                  y={bar.valueY}
                  textAnchor="middle"
                  fill="#0F172A"
                  fontSize="11"
                  fontWeight="700"
                >
                  {formatCurrency(bar.value)}
                </text>
                <text
                  x={bar.x + barWidth / 2}
                  y={chartHeight - 22}
                  textAnchor="middle"
                  fill="#334155"
                  fontSize="10"
                  fontWeight="700"
                >
                  {bar.label}
                </text>
              </g>
            ))}
        </svg>
      </Box>
    </Paper>
  )
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <Paper elevation={0} sx={{ p: 2.5, minHeight: 108, borderRadius: 2, border: '1px solid #E2E8F0', bgcolor: '#fff', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
      <Typography sx={{ color: '#64748B', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', mb: 0.5 }}>
        {label}
      </Typography>
      <Typography sx={{ fontSize: 20, fontWeight: 800, color: '#06283D' }}>
        {value}
      </Typography>
    </Paper>
  )
}
