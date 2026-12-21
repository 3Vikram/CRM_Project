import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Alert, Box, Button, Chip, CircularProgress, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material'
import { ArrowBack, Description } from '@mui/icons-material'
import { getAssetById, triggerInventoryRefresh, type Asset } from '@/hooks/useAssets'

type OpfProduct = {
  product?: string
  productName?: string
  description?: string
  productDescription?: string
  productModel?: string
  quantity?: number | string
  unitPrice?: number | string
  tax?: string | number
  hsnSac?: string
  uom?: string
}

type OpfOption = {
  _id: string
  opfNo: string
  customerId?: string | null
  customerName?: string
  contactPerson?: string
  customerPONo?: string
  customerPONumber?: string
  customerPODate?: string
  transactionType?: 'Rent' | 'Sold' | ''
  products?: OpfProduct[]
  product?: string
  productName?: string
  description?: string
  unitPrice?: number | string
  tax?: string | number
}

type BulkGroup = {
  key: string
  opf: OpfOption
  assets: Asset[]
}

type SubmissionResult = {
  key: string
  opfNo: string
  dcNumber?: string
  success: boolean
  message: string
}

type AssetPricing = {
  unitPrice: string
  tax: string
}

type CustomerAddress = {
  addressLine1?: string
  area?: string
  city?: string
  state?: string
  pincode?: string
  country?: string
}

type CustomerOption = {
  id: string
  name: string
  billToAddress?: CustomerAddress
  shipToAddress?: CustomerAddress
  shipToSameAsBilling?: boolean
  gstNumber?: string
  email?: string
}

const SALES_API_URL = '/api'
const API_URL = import.meta.env.VITE_API_URL || ''
const normalize = (value?: string | null) => String(value || '').trim().toLowerCase()

const getOpfProducts = (opf: OpfOption): OpfProduct[] =>
  Array.isArray(opf.products) && opf.products.length > 0 ? opf.products : [opf]

const matchesAsset = (product: OpfProduct, asset: Asset) =>
  normalize(product.productName || product.product) === normalize(asset.productName || asset.name)

const fetchOpfCandidates = async (productName: string): Promise<OpfOption[]> => {
  const records: OpfOption[] = []
  let page = 1
  let totalPages = 1

  do {
    const query = new URLSearchParams({ product: productName, page: String(page), limit: '100' })
    const response = await fetch(`${SALES_API_URL}/opf/inventory-options?${query}`)
    const result = await response.json().catch(() => ({})) as {
      success?: boolean
      data?: OpfOption[]
      pagination?: { totalPages?: number }
      message?: string
      error?: string
    }
    if (!response.ok || result.success !== true || !Array.isArray(result.data)) {
      throw new Error(result.message || result.error || `Unable to load OPFs for ${productName}.`)
    }
    records.push(...result.data)
    totalPages = Number(result.pagination?.totalPages) || 1
    page += 1
  } while (page <= totalPages)

  return records
}

const fetchSalesCustomers = async (): Promise<CustomerOption[]> => {
  const response = await fetch(`${SALES_API_URL}/customers/inventory-options`)
  const result = await response.json().catch(() => ({})) as {
    success?: boolean
    data?: Array<{
      id?: string
      customerName?: string
      companyName?: string
      billToAddress?: CustomerAddress
      shipToAddress?: CustomerAddress
      shipToSameAsBilling?: boolean
      gstNumber?: string
      email?: string
    }>
    message?: string
  }
  if (!response.ok || result.success !== true || !Array.isArray(result.data)) {
    throw new Error(result.message || `Unable to load customer details (HTTP ${response.status}).`)
  }
  return result.data.flatMap((customer) => {
    const id = customer.id?.trim()
    const name = customer.customerName?.trim() || customer.companyName?.trim()
    return id && name
      ? [{
          id,
          name,
          billToAddress: customer.billToAddress || {},
          shipToAddress: customer.shipToAddress || {},
          shipToSameAsBilling: customer.shipToSameAsBilling !== false,
          gstNumber: customer.gstNumber || '',
          email: customer.email || '',
        }]
      : []
  })
}

const findMatchingOpfProduct = (opf: OpfOption, asset: Asset) =>
  getOpfProducts(opf).find((product) => matchesAsset(product, asset))

const getTax = (value?: string | number) =>
  Number(String(value || '').match(/\d+(?:\.\d+)?/)?.[0] || 0)

const getOpfUnitPrice = (opf: OpfOption | undefined, asset: Asset) => {
  const product = opf ? findMatchingOpfProduct(opf, asset) : undefined
  const value = product?.unitPrice
  if (value == null || String(value).trim() === '') return ''
  const price = Number(value)
  return Number.isFinite(price) && price >= 0 ? String(price) : ''
}

const getAssetPricing = (opf: OpfOption | undefined, asset: Asset): AssetPricing => {
  const product = opf ? findMatchingOpfProduct(opf, asset) : undefined
  const productTax = product?.tax
  const tax = productTax == null || String(productTax).trim() === ''
    ? getTax(asset.gst)
    : getTax(productTax)
  return { unitPrice: getOpfUnitPrice(opf, asset), tax: String(tax) }
}

const createRequestId = (value: string) => {
  let first = 2166136261
  let second = 5381
  for (let index = 0; index < value.length; index += 1) {
    const character = value.charCodeAt(index)
    first = Math.imul(first ^ character, 16777619)
    second = Math.imul(second, 33) ^ character
  }
  return `bulkdc-${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`
}

export default function BulkDeliveryChallanPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const assetIds = useMemo(() => {
    const state = location.state as { assetIds?: string[] } | null
    return Array.isArray(state?.assetIds) ? Array.from(new Set(state.assetIds.filter(Boolean))) : []
  }, [location.state])
  const [assets, setAssets] = useState<Asset[]>([])
  const [candidatesByAssetId, setCandidatesByAssetId] = useState<Record<string, OpfOption[]>>({})
  const [opfByAssetId, setOpfByAssetId] = useState<Record<string, string>>({})
  const [pricingByAssetId, setPricingByAssetId] = useState<Record<string, AssetPricing>>({})
  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([])
  const [loading, setLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [submissionResults, setSubmissionResults] = useState<SubmissionResult[]>([])

  useEffect(() => {
    let cancelled = false

    const loadSelection = async () => {
      setLoading(true)
      setLoadError('')
      setAssets([])
      setCandidatesByAssetId({})
      setOpfByAssetId({})
      setPricingByAssetId({})
      setSubmissionResults([])

      if (!assetIds.length) {
        setLoadError('Select one or more assets from In Stock to create Delivery Challans.')
        setLoading(false)
        return
      }

      try {
        const selectedAssets = await Promise.all(assetIds.map((id) => getAssetById(id)))
        const unavailable = selectedAssets.find((asset) => normalize(asset.status) !== 'available')
        if (unavailable) {
          throw new Error(`${unavailable.productSerialNumber || unavailable.serialNumber || unavailable.assetId} is no longer In Stock.`)
        }

        const productNames = Array.from(new Set(selectedAssets.map((asset) => asset.productName || asset.name)))
        const [customerRecords, ...productCandidates] = await Promise.all([
          fetchSalesCustomers(),
          ...productNames.map((productName) => fetchOpfCandidates(productName)),
        ])
        const candidatesByProduct = new Map<string, OpfOption[]>(
          productNames.map((productName, index) => [normalize(productName), productCandidates[index] as OpfOption[]])
        )

        const candidates: Record<string, OpfOption[]> = {}
        const assignments: Record<string, string> = {}
        const pricing: Record<string, AssetPricing> = {}
        for (const asset of selectedAssets) {
          const productCandidates = candidatesByProduct.get(normalize(asset.productName || asset.name)) || []
          let matches = productCandidates.filter((opf) => getOpfProducts(opf).some((product) => matchesAsset(product, asset)))
          if (asset.currentOPFNo) {
            matches = matches.filter((opf) => normalize(opf.opfNo) === normalize(asset.currentOPFNo))
          }
          candidates[asset.id] = matches
          const eligibleMatches = matches.filter((opf) => opf.transactionType === 'Rent' || opf.transactionType === 'Sold')
          if (eligibleMatches.length === 1) assignments[asset.id] = eligibleMatches[0]._id
          const assignedOpf = eligibleMatches.find((opf) => opf._id === assignments[asset.id])
          pricing[asset.id] = getAssetPricing(assignedOpf, asset)
        }

        if (cancelled) return
        setAssets(selectedAssets)
        setCustomerOptions(customerRecords)
        setCandidatesByAssetId(candidates)
        setOpfByAssetId(assignments)
        setPricingByAssetId(pricing)
      } catch (error) {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : 'Unable to load the selected assets and OPFs.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadSelection()
    return () => {
      cancelled = true
    }
  }, [assetIds])

  const groups = useMemo(() => {
    const grouped = new Map<string, BulkGroup>()
    for (const asset of assets) {
      const opf = (candidatesByAssetId[asset.id] || []).find((candidate) => candidate._id === opfByAssetId[asset.id])
      if (!opf || !opf.transactionType) continue
      const customerKey = normalize(opf.customerId || opf.customerName)
      const key = JSON.stringify([opf._id, opf.opfNo, customerKey, opf.transactionType])
      const group = grouped.get(key)
      if (group) group.assets.push(asset)
      else grouped.set(key, { key, opf, assets: [asset] })
    }
    return Array.from(grouped.values())
  }, [assets, candidatesByAssetId, opfByAssetId])

  const unresolvedAssets = assets.filter((asset) => {
    const selectedId = opfByAssetId[asset.id]
    return !(candidatesByAssetId[asset.id] || []).some(
      (candidate) => candidate._id === selectedId
        && (candidate.transactionType === 'Rent' || candidate.transactionType === 'Sold')
    )
  })

  const updateAssignment = (assetId: string, opfId: string) => {
    setOpfByAssetId((current) => ({ ...current, [assetId]: opfId }))
    const asset = assets.find((candidate) => candidate.id === assetId)
    const opf = candidatesByAssetId[assetId]?.find((candidate) => candidate._id === opfId)
    if (asset) {
      setPricingByAssetId((current) => ({
        ...current,
        [assetId]: getAssetPricing(opf, asset),
      }))
    }
    setSubmissionResults([])
  }

  const updateAssetPricing = (assetId: string, field: keyof AssetPricing, value: string) => {
    setPricingByAssetId((current) => ({
      ...current,
      [assetId]: {
        ...(current[assetId] || { unitPrice: '', tax: '0' }),
        [field]: value,
      },
    }))
    setSubmissionResults([])
  }

  const createGroup = async (group: BulkGroup): Promise<SubmissionResult> => {
    const customerName = group.opf.customerName?.trim() || ''
    const customerId = String(group.opf.customerId || '')
    const contactPerson = group.opf.contactPerson?.trim() || ''
    const poNo = (group.opf.customerPONo || group.opf.customerPONumber || '').trim()
    const selectedCustomer = customerOptions.find((customer) => customer.id === customerId)
      || customerOptions.find((customer) => normalize(customer.name) === normalize(customerName))
    const serialAssetIds = group.assets.map((asset) => asset.id).sort()
    const requestId = createRequestId(JSON.stringify([group.opf._id, serialAssetIds]))
    const items = group.assets.map((asset) => {
      const opfProduct = findMatchingOpfProduct(group.opf, asset)
      if (!opfProduct) {
        throw new Error(`${asset.productSerialNumber || asset.serialNumber || asset.assetId} is not listed on ${group.opf.opfNo}.`)
      }
      return {
        productId: asset.productId || '',
        productName: asset.productName || asset.name,
        productModel: asset.productModel || '',
        description: asset.productDescription || asset.description || opfProduct.description || opfProduct.productDescription || '',
        serialNumber: asset.productSerialNumber || asset.serialNumber || '',
        assetId: asset.id,
        hsnSac: asset.hsnSac || opfProduct.hsnSac || '',
        quantity: 1,
        uom: opfProduct.uom || '',
        unitPrice: Number(pricingByAssetId[asset.id]?.unitPrice),
        tax: Number(pricingByAssetId[asset.id]?.tax),
      }
    })

    const response = await fetch(`${API_URL}/api/delivery-challans`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId,
        dcDate: new Date().toISOString().slice(0, 10),
        opfId: group.opf._id,
        opfNo: group.opf.opfNo,
        transactionType: group.opf.transactionType,
        customerName,
        customerId,
        customer: selectedCustomer ? {
          name: selectedCustomer.name,
          addressLine1: selectedCustomer.billToAddress?.addressLine1 || '',
          area: selectedCustomer.billToAddress?.area || '',
          city: selectedCustomer.billToAddress?.city || '',
          state: selectedCustomer.billToAddress?.state || '',
          pincode: selectedCustomer.billToAddress?.pincode || '',
          country: selectedCustomer.billToAddress?.country || '',
          gstNumber: selectedCustomer.gstNumber || '',
          email: selectedCustomer.email || '',
          shipToSameAsBilling: selectedCustomer.shipToSameAsBilling !== false,
          shipToAddress: {
            addressLine1: selectedCustomer.shipToAddress?.addressLine1 || '',
            area: selectedCustomer.shipToAddress?.area || '',
            city: selectedCustomer.shipToAddress?.city || '',
            state: selectedCustomer.shipToAddress?.state || '',
            pincode: selectedCustomer.shipToAddress?.pincode || '',
            country: selectedCustomer.shipToAddress?.country || '',
          },
        } : { name: customerName, contactPerson },
        contactPerson,
        poNo,
        poDate: group.opf.customerPODate || null,
        status: 'Open',
        items,
      }),
    })
    const result = await response.json().catch(() => ({})) as {
      id?: string
      _id?: string
      challanNumber?: string
      deliveryStatus?: string
      error?: string
      challan?: { challanNumber?: string; deliveryStatus?: string }
    }
    const challanNumber = result.challanNumber || result.challan?.challanNumber
    const deliveryStatus = result.deliveryStatus || result.challan?.deliveryStatus
    if (!response.ok || deliveryStatus !== 'Dispatched') {
      return {
        key: group.key,
        opfNo: group.opf.opfNo,
        dcNumber: challanNumber,
        success: false,
        message: result.error || `Delivery Challan for ${group.opf.opfNo} was not dispatched.`,
      }
    }
    return {
      key: group.key,
      opfNo: group.opf.opfNo,
      dcNumber: challanNumber,
      success: true,
      message: `Created ${challanNumber || 'Delivery Challan'} with ${group.assets.length} asset(s).`,
    }
  }

  const submitGroups = async () => {
    if (loading || isSubmitting || unresolvedAssets.length > 0 || pricingErrors.length > 0 || groups.length === 0) return
    setIsSubmitting(true)
    setLoadError('')
    const results = [...submissionResults]

    try {
      for (const group of groups) {
        if (results.some((result) => result.key === group.key && result.success)) continue
        try {
          const result = await createGroup(group)
          const existingIndex = results.findIndex((entry) => entry.key === group.key)
          if (existingIndex >= 0) results[existingIndex] = result
          else results.push(result)
        } catch (error) {
          const failure: SubmissionResult = {
            key: group.key,
            opfNo: group.opf.opfNo,
            success: false,
            message: error instanceof Error ? error.message : `Unable to create the DC for ${group.opf.opfNo}.`,
          }
          const existingIndex = results.findIndex((entry) => entry.key === group.key)
          if (existingIndex >= 0) results[existingIndex] = failure
          else results.push(failure)
        }
        setSubmissionResults([...results])
      }

      if (results.length && results.every((result) => result.success)) {
        triggerInventoryRefresh()
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const successfulCount = submissionResults.filter((result) => result.success).length
  const failedCount = submissionResults.filter((result) => !result.success).length
  const pricingErrors = assets.filter((asset) => {
    const unitPrice = pricingByAssetId[asset.id]?.unitPrice.trim() || ''
    const value = Number(unitPrice)
    return unitPrice === '' || !Number.isFinite(value) || value < 0
  })
  const getGroupTotals = (group: BulkGroup) => {
    const subtotal = group.assets.reduce((total, asset) => {
      const unitPrice = Number(pricingByAssetId[asset.id]?.unitPrice) || 0
      return total + 1 * unitPrice
    }, 0)
    const taxTotal = group.assets.reduce((total, asset) => {
      const unitPrice = Number(pricingByAssetId[asset.id]?.unitPrice) || 0
      const tax = Number(pricingByAssetId[asset.id]?.tax) || 0
      return total + 1 * unitPrice * tax / 100
    }, 0)
    return {
      subtotal: Number(subtotal.toFixed(2)),
      taxTotal: Number(taxTotal.toFixed(2)),
      grandTotal: Number((subtotal + taxTotal).toFixed(2)),
    }
  }
  const formatMoney = (value: number) =>
    new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, backgroundColor: '#F4F6F8', minHeight: '100%', p: { xs: 2, md: 3 } }}>
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'stretch', sm: 'center' }, gap: 2, justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 700, color: '#06283D' }}>BULK DELIVERY CHALLAN</Typography>
          <Typography color="text.secondary">Review selected assets and create one Delivery Challan per OPF, customer, and transaction type.</Typography>
        </Box>
        <Button startIcon={<ArrowBack />} variant="outlined" onClick={() => navigate('/inventory/in-stock')}>Back to In Stock</Button>
      </Box>

      {loadError && <Alert severity="error">{loadError}</Alert>}
      {loading && <Paper sx={{ p: 4, display: 'flex', justifyContent: 'center' }}><CircularProgress /></Paper>}
      {!loading && assets.length > 0 && (
        <>
          {unresolvedAssets.length > 0 && (
            <Alert severity="warning">
              Assign an eligible Rent or Sold OPF to each unresolved asset. Assets with a unique matching OPF are assigned automatically; where multiple OPFs contain the same product, choose the correct order.
            </Alert>
          )}

          <Paper variant="outlined" sx={{ borderColor: '#DDE4EA', borderRadius: 2, overflow: 'hidden' }}>
            <Typography variant="h6" sx={{ px: 2.5, pt: 2, fontWeight: 700, color: '#06283D' }}>Product Details</Typography>
            <Box sx={{ overflowX: 'auto', p: 2 }}>
              <table style={{ width: '100%', minWidth: 1420, borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ backgroundColor: '#0B1F33', color: '#fff' }}>
                    {['Product', 'Description', 'Product Model', 'Serial Number', 'Quantity', 'Unit Price', 'Tax', 'Amount', 'OPF Number'].map((heading) => (
                      <th key={heading} style={{ padding: '12px 10px', whiteSpace: 'nowrap', fontSize: 12, textTransform: 'uppercase' }}>{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {assets.map((asset) => {
                    const candidates = candidatesByAssetId[asset.id] || []
                    const eligibleCandidates = candidates.filter((opf) => opf.transactionType === 'Rent' || opf.transactionType === 'Sold')
                    const selectedOpfId = opfByAssetId[asset.id] || ''
                    const pricing = pricingByAssetId[asset.id] || { unitPrice: '', tax: '0' }
                    const quantity = 1
                    const unitPriceValue = Number(pricing.unitPrice)
                    const validUnitPrice = pricing.unitPrice.trim() !== '' && Number.isFinite(unitPriceValue) && unitPriceValue >= 0
                    const amount = quantity * unitPriceValue
                    const taxValue = Number(pricing.tax)
                    const validTax = pricing.tax.trim() !== '' && Number.isFinite(taxValue) && taxValue >= 0
                    const serialNumber = asset.productSerialNumber || asset.serialNumber || asset.assetId
                    return (
                      <tr key={asset.id} style={{ borderBottom: '1px solid #DDE4EA' }}>
                        <td style={{ padding: '10px', fontWeight: 600, color: '#06283D' }}>{asset.productName || asset.name}</td>
                        <td style={{ padding: '10px', maxWidth: 260 }}>{asset.productDescription || asset.description || '—'}</td>
                        <td style={{ padding: '10px' }}>{asset.productModel || '—'}</td>
                        <td style={{ padding: '10px', whiteSpace: 'nowrap' }}>{serialNumber || '—'}</td>
                        <td style={{ padding: '10px', textAlign: 'right' }}>{quantity}</td>
                        <td style={{ padding: '10px', minWidth: 150 }}>
                          <TextField
                            size="small"
                            type="number"
                            label="Unit Price"
                            value={pricing.unitPrice}
                            onChange={(event) => updateAssetPricing(asset.id, 'unitPrice', event.target.value)}
                            slotProps={{ htmlInput: { min: 0, step: '0.01' } }}
                            error={!validUnitPrice}
                            helperText={!validUnitPrice ? 'Enter price' : undefined}
                          />
                        </td>
                        <td style={{ padding: '10px', minWidth: 120 }}>
                          <TextField
                            size="small"
                            type="number"
                            label="Tax %"
                            value={pricing.tax}
                            onChange={(event) => updateAssetPricing(asset.id, 'tax', event.target.value)}
                            slotProps={{ htmlInput: { min: 0, step: '0.01' } }}
                            error={!validTax}
                            helperText={!validTax ? 'Enter tax' : undefined}
                          />
                        </td>
                        <td style={{ padding: '10px', whiteSpace: 'nowrap', textAlign: 'right', fontWeight: 600 }}>
                          {validUnitPrice ? `INR ${formatMoney(amount)}` : '—'}
                        </td>
                        <td style={{ padding: '10px', minWidth: 270 }}>
                          {eligibleCandidates.length > 0 ? (
                            <TextField
                              select
                              size="small"
                              label="OPF Number"
                              value={selectedOpfId}
                              onChange={(event) => updateAssignment(asset.id, event.target.value)}
                              fullWidth
                            >
                              <MenuItem value="">Select matching OPF</MenuItem>
                              {eligibleCandidates.map((opf) => (
                                <MenuItem key={opf._id} value={opf._id}>
                                  {opf.opfNo} · {opf.customerName || 'Customer'} · {opf.transactionType}
                                </MenuItem>
                              ))}
                            </TextField>
                          ) : (
                            <Typography color="error" variant="body2">
                              {candidates.length
                                ? 'OPF has no eligible Rent/Sold transaction.'
                                : asset.currentOPFNo
                                  ? `No matching product on ${asset.currentOPFNo}.`
                                  : 'No matching OPF.'}
                            </Typography>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </Box>
          </Paper>
          {pricingErrors.length > 0 && (
            <Alert severity="info">
              Enter a non-negative Unit Price for each asset before generating the DCs. Rental prices are taken from the selected OPF when available; asset purchase prices are not used as rental charges.
            </Alert>
          )}

          <Box>
            <Typography variant="h6" sx={{ mb: 1.5, fontWeight: 700, color: '#06283D' }}>Delivery Challan Groups</Typography>
            {groups.length === 0 ? (
              <Alert severity="info">Select a valid OPF for each asset to preview the grouped Delivery Challans.</Alert>
            ) : (
              <Stack spacing={2}>
                {groups.map((group) => (
                  <Paper key={group.key} variant="outlined" sx={{ p: 2.5, borderColor: '#DDE4EA', borderRadius: 2 }}>
                    <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 1, mb: 1.5, justifyContent: 'space-between' }}>
                      <Box>
                        <Typography sx={{ fontWeight: 700, color: '#06283D' }}>{group.opf.opfNo}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {group.opf.customerName} · {group.opf.transactionType} · PO {group.opf.customerPONo || group.opf.customerPONumber || '—'}
                        </Typography>
                      </Box>
                      <Chip icon={<Description />} label={`${group.assets.length} asset(s)`} color="primary" variant="outlined" />
                    </Box>
                    {group.assets.map((asset) => {
                      const pricing = pricingByAssetId[asset.id] || { unitPrice: '', tax: '0' }
                      const unitPrice = Number(pricing.unitPrice) || 0
                      const tax = Number(pricing.tax) || 0
                      const quantity = 1
                      const amount = quantity * unitPrice
                      return (
                      <Typography key={asset.id} variant="body2" sx={{ py: 0.4 }}>
                        {asset.productSerialNumber || asset.serialNumber || asset.assetId} — {asset.productName || asset.name} / {asset.productModel || '—'} · Qty {quantity} × INR {formatMoney(unitPrice)} · Tax {formatMoney(tax)}% · Amount INR {formatMoney(amount)}
                      </Typography>
                      )
                    })}
                    {(() => {
                      const totals = getGroupTotals(group)
                      return (
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2, mt: 2, pt: 1.5, borderTop: '1px solid #DDE4EA' }}>
                          <Typography variant="body2">Subtotal: <strong>INR {formatMoney(totals.subtotal)}</strong></Typography>
                          <Typography variant="body2">Tax: <strong>INR {formatMoney(totals.taxTotal)}</strong></Typography>
                          <Typography variant="body2">DC Total: <strong>INR {formatMoney(totals.grandTotal)}</strong></Typography>
                        </Box>
                      )
                    })()}
                  </Paper>
                ))}
              </Stack>
            )}
          </Box>

          {submissionResults.length > 0 && (
            <Stack spacing={1}>
              {submissionResults.map((result) => (
                <Alert key={result.key} severity={result.success ? 'success' : 'error'}>
                  {result.message}
                </Alert>
              ))}
              {failedCount > 0 && (
                <Typography variant="body2" color="text.secondary">
                  {successfulCount} group(s) completed; {failedCount} group(s) need attention. Retry uses the same group request IDs and will not create duplicate challans.
                </Typography>
              )}
              {successfulCount > 0 && (
                <Button variant="outlined" onClick={() => navigate('/inventory/dc-register')}>
                  View Delivery Challans
                </Button>
              )}
            </Stack>
          )}

          <Box sx={{ display: 'flex', flexDirection: 'row', gap: 1.5, justifyContent: 'flex-end' }}>
            <Button variant="outlined" onClick={() => navigate('/inventory/in-stock')}>Cancel</Button>
            <Button
              variant="contained"
              onClick={() => void submitGroups()}
              disabled={isSubmitting || unresolvedAssets.length > 0 || pricingErrors.length > 0 || groups.length === 0}
              sx={{ bgcolor: '#0B1F33', '&:hover': { bgcolor: '#142c45' } }}
            >
              {isSubmitting ? 'Creating DCs…' : failedCount ? 'Retry Failed Groups' : 'Generate Delivery Challans'}
            </Button>
          </Box>
        </>
      )}
    </Box>
  )
}
