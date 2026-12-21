'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Autocomplete, TextField } from '@mui/material'
import { Download, Plus, Save, Trash2, RotateCcw, User, Package, Eye } from 'lucide-react'
import { Toast } from '@/components/toast'
import { downloadExcelReport } from '@/lib/downloadExcelReport'
import { getAssetById, type Asset } from '@/hooks/useAssets'
import DeliveryChallanPreview, { type DeliveryChallanDocument } from './DeliveryChallanPreview'

type ProductOption = {
  id: string
  productName: string
  description: string
  price: number
  gst: string | number
  hsnSac?: string
}

type CustomerOption = {
  id: string
  name: string
  contact?: string
  billToAddress: CustomerAddress
  shipToAddress: CustomerAddress
  shipToSameAsBilling: boolean
  gstNumber?: string
  email?: string
}

type CustomerAddress = {
  addressLine1?: string
  area?: string
  city?: string
  state?: string
  pincode?: string
  country?: string
}

type ProductRow = {
  id: string
  productId: string
  productName: string
  description: string
  serialNumber: string
  productModel: string
  opfProductIndex?: string
  hsnSac: string
  quantity: string
  uom: string
  unitPrice: string
  tax: string
  isFromOpf: boolean
  assetId?: string
}

type DeliveryChallanForm = {
  dcDate: string
  opfId: string
  opfNo: string
  transactionType: 'Rent' | 'Sold' | ''
  customerName: string
  customerId: string
  contactPerson: string
  poNo: string
  poDate: string
  accountManager: string
  despatchDocumentNo: string
  dcType: string
  validityInDays: string
  deliveryInDays: string
  expectedClosure: string
  currency: string
  dispatchedThrough: string
  destination: string
  returnDate: string
  deliveryNote: string
  status: string
}

type DashboardRow = {
  id: string
  dcNo: string
  createdBy: string
  customerName: string
  contactPerson: string
  product: string
  serialNumber: string
  quantity: number
  currency: string
  grandTotal: number
  items: Array<{
    productName: string
    productModel: string
    serialNumber: string
    quantity: number
    unitPrice: number
    tax: number
    lineTotal: number
  }>
  opfNo: string
  transactionType: 'Rent' | 'Sold' | ''
  deliveryStatus: string
  assetId: string
  pdfUrl: string
  dcDate: string
  status: string
}

type DeliveryChallanRecord = {
  id?: string
  _id?: string
  challanNumber?: string
  dcDate?: string
  transactionType?: 'Rent' | 'Sold' | ''
  dispatchStatus?: string
  pdfUrl?: string
  deliveryStatus?: string
  dispatchName?: string
  createdBy?: string
  customerName?: string
  customerId?: string
  customer?: {
    name?: string
    addressLine1?: string
    area?: string
    city?: string
    state?: string
    pincode?: string
    country?: string
    gstNumber?: string
    email?: string
    shipToSameAsBilling?: boolean
    shipToAddress?: CustomerAddress
  }
  contactPerson?: string
  status?: string
  createdAt?: string
  opfId?: string
  opfNo?: string
  accountManager?: string
  poNo?: string
  poDate?: string
  despatchDocumentNo?: string
  dcType?: string
  validityInDays?: number | null
  deliveryInDays?: number | null
  expectedClosure?: string
  currency?: string
  subtotal?: number
  taxTotal?: number
  grandTotal?: number
  dispatchedThrough?: string
  destination?: string
  returnDate?: string
  deliveryNote?: string
  items?: Array<{
    productId?: string
    productName?: string
    productModel?: string
    description?: string
    serialNumber?: string
    assetId?: string
    quantity?: number
    hsnSac?: string
    uom?: string
    unitPrice?: number
    tax?: number
    lineTotal?: number
  }>
}

type SalesOPFRecord = {
  _id: string
  customerId?: string | null
  opfNo?: string
  quotationType?: 'rent' | 'sold'
  transactionType?: 'Rent' | 'Sold'
}

type SalesOPFProduct = {
  product?: string
  productName?: string
  productModel?: string
  description?: string
  productDescription?: string
  serialNumber?: string
  hsnSac?: string
  uom?: string
  quantity?: number | string
  unitPrice?: number | string
  tax?: string | number
}

type SalesOPFDetails = SalesOPFRecord & {
  customerName?: string
  contactPerson?: string
  customerPONo?: string
  customerPODate?: string
  quotationType?: 'rent' | 'sold'
  transactionType?: 'Rent' | 'Sold'
  product?: string
  productName?: string
  productModel?: string
  description?: string
  productDescription?: string
  quantity?: number | string
  unitPrice?: number | string
  tax?: string
  serialNumber?: string
  products?: SalesOPFProduct[]
}

const API_URL = import.meta.env.VITE_API_URL || ''
const SALES_API_URL = '/api'
const OPF_PRODUCT_VALIDATION_MESSAGE = 'The selected product is not available in this OPF.'

const fetchSalesCustomerOptions = async (): Promise<CustomerOption[]> => {
  const response = await fetch(`${SALES_API_URL}/customers/inventory-options`, {
    headers: getSalesAuthHeaders(),
  })
  const result = await response.json().catch(() => ({})) as {
    success?: boolean
    data?: Array<{
      id?: string
      customerName?: string
      companyName?: string
      contactPersons?: string[]
      primaryContactPerson?: string
      billToAddress?: CustomerAddress
      shipToAddress?: CustomerAddress
      shipToSameAsBilling?: boolean
      gstNumber?: string
      email?: string
    }>
    message?: string
  }

  if (!response.ok || result.success !== true || !Array.isArray(result.data)) {
    throw new Error(result.message || `Unable to load customers (HTTP ${response.status}).`)
  }

  return result.data.flatMap((customer) => {
    const id = customer.id?.trim()
    const name = customer.customerName?.trim() || customer.companyName?.trim()
    return id && name
      ? [{
          id,
          name,
          contact: customer.primaryContactPerson?.trim() || customer.contactPersons?.[0]?.trim() || '',
          billToAddress: customer.billToAddress || {},
          shipToAddress: customer.shipToAddress || {},
          shipToSameAsBilling: customer.shipToSameAsBilling !== false,
          gstNumber: customer.gstNumber || '',
          email: customer.email || '',
        }]
      : []
  })
}

const mapCustomerToChallanCustomer = (customer: CustomerOption) => ({
  name: customer.name,
  addressLine1: customer.billToAddress.addressLine1 || '',
  area: customer.billToAddress.area || '',
  city: customer.billToAddress.city || '',
  state: customer.billToAddress.state || '',
  pincode: customer.billToAddress.pincode || '',
  country: customer.billToAddress.country || '',
  gstNumber: customer.gstNumber || '',
  email: customer.email || '',
  shipToSameAsBilling: customer.shipToSameAsBilling,
  shipToAddress: {
    addressLine1: customer.shipToAddress.addressLine1 || '',
    area: customer.shipToAddress.area || '',
    city: customer.shipToAddress.city || '',
    state: customer.shipToAddress.state || '',
    pincode: customer.shipToAddress.pincode || '',
    country: customer.shipToAddress.country || '',
  },
})

const getSalesAuthHeaders = (): Record<string, string> => {
  for (const key of ['synov_employee_auth', 'synov_admin_auth']) {
    const value = window.localStorage.getItem(key) || window.sessionStorage.getItem(key)
    if (!value) continue

    try {
      const auth = JSON.parse(value) as { token?: string }
      if (auth.token) return { Authorization: `Bearer ${auth.token}` }
    } catch {
      // Ignore malformed Sales auth data, matching the Sales auth helper.
    }
  }

  return {}
}

const makeRowId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

const createEmptyRow = (): ProductRow => ({
  id: makeRowId(),
  productId: '',
  productName: '',
  description: '',
  serialNumber: '',
  productModel: '',
  opfProductIndex: undefined,
  hsnSac: '',
  quantity: '',
  uom: '',
  unitPrice: '',
  tax: '',
  isFromOpf: false,
})

const emptyForm = (): DeliveryChallanForm => ({
  dcDate: new Date().toISOString().slice(0, 10),
  opfId: '',
  opfNo: '',
  transactionType: '',
  customerName: '',
  customerId: '',
  contactPerson: '',
  accountManager: '',
  poNo: '',
  poDate: '',
  despatchDocumentNo: '',
  dcType: '',
  validityInDays: '',
  deliveryInDays: '',
  expectedClosure: '',
  currency: '',
  dispatchedThrough: '',
  destination: '',
  returnDate: '',
  deliveryNote: '',
  status: 'Open',
})

const mapChallanToDashboardRow = (challan: DeliveryChallanRecord): DashboardRow => {
  const challanItems = Array.isArray(challan.items) ? challan.items : []
  const items = challanItems.map((item) => {
    const quantity = Number(item.quantity) || 0
    const unitPrice = Number(item.unitPrice) || 0
    const tax = Number(item.tax) || 0
    return {
      productName: item.productName || '',
      productModel: item.productModel || '',
      serialNumber: item.serialNumber || '',
      quantity,
      unitPrice,
      tax,
      lineTotal: Number(item.lineTotal ?? quantity * unitPrice * (1 + tax / 100)),
    }
  })
  const computedGrandTotal = items.reduce((total, item) => total + item.lineTotal, 0)
  return {
    id: String(challan.id || challan._id || ''),
    dcNo: challan.challanNumber || 'â€”',
    createdBy: challan.createdBy || 'â€”',
    customerName: challan.customerName || 'â€”',
    contactPerson: challan.contactPerson || 'â€”',
    product: challanItems
      .map((item: { productName?: string }) => item.productName)
      .filter(Boolean)
      .join(', ') || 'â€”',
    serialNumber: challanItems
      .map((item) => item.serialNumber)
      .filter(Boolean)
      .join(', ') || 'â€”',
    quantity: challanItems.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
    currency: challan.currency || 'INR',
    grandTotal: challan.grandTotal == null ? computedGrandTotal : Number(challan.grandTotal),
    items,
    opfNo: challan.opfNo || 'â€”',
    transactionType: challan.transactionType || '',
    deliveryStatus: challan.deliveryStatus || challan.status || 'Pending',
    assetId: challanItems.find((item) => item.assetId)?.assetId || '',
    pdfUrl: challan.pdfUrl || '',
    dcDate: challan.dcDate
      ? new Date(challan.dcDate).toISOString().slice(0, 10)
      : challan.createdAt ? new Date(challan.createdAt).toISOString().slice(0, 10) : 'â€”',
    status: challan.status || 'â€”',
  }
}

const formatMoney = (value: number) =>
  new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)

const getRowSerialNumbers = (row: DashboardRow) => Array.from(
  new Set(
    row.serialNumber
      .split(',')
      .map((serialNumber) => serialNumber.trim())
      .filter((serialNumber) => serialNumber && serialNumber !== 'â€”' && serialNumber !== '—')
  )
)

export default function DCTrackingPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const requestedAssetId = (location.state as { assetId?: string } | null)?.assetId
  const initializedAssetId = useRef('')
  const requestId = useRef('')
  const opfFetchSequence = useRef(0)
  const [opfOptions, setOpfOptions] = useState<SalesOPFRecord[]>([])
  const [opfLoadStatus, setOpfLoadStatus] = useState<'loading' | 'loaded' | 'error'>('loading')
  const [opfLoadError, setOpfLoadError] = useState('')
  const [opfCustomerNameLocked, setOpfCustomerNameLocked] = useState(false)
  const [opfContactPersonLocked, setOpfContactPersonLocked] = useState(false)
  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([])
  const [productOptions, setProductOptions] = useState<ProductOption[]>([])
  const [opfProducts, setOpfProducts] = useState<SalesOPFProduct[]>([])
  const [opfProductsLoaded, setOpfProductsLoaded] = useState(true)
  const [opfProductValidationError, setOpfProductValidationError] = useState('')
  const [rows, setRows] = useState<ProductRow[]>([createEmptyRow()])
  const [dcRows, setDcRows] = useState<DashboardRow[]>([])
  const [serialNumberFilter, setSerialNumberFilter] = useState('')
  const [opfNumberFilter, setOpfNumberFilter] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [showForm, setShowForm] = useState(false)
  const [editingDcId, setEditingDcId] = useState<string | null>(null)
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null)
  const [form, setForm] = useState<DeliveryChallanForm>(emptyForm)
  const [dispatchName, setDispatchName] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [retryingDispatchId, setRetryingDispatchId] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [previewChallan, setPreviewChallan] = useState<DeliveryChallanDocument | null>(null)
  const [autoSavePdfId, setAutoSavePdfId] = useState('')
  const [isPreviewLoading, setIsPreviewLoading] = useState(false)
  const [toastMessage, setToastMessage] = useState('')
  const [toastType, setToastType] = useState<'success' | 'error' | 'info'>('success')

  useEffect(() => {
    const fetchOPFs = async () => {
      try {
        const records: SalesOPFRecord[] = []
        let page = 1
        let totalPages = 1

        do {
          const response = await fetch(`${SALES_API_URL}/opf/inventory-options?page=${page}&limit=100`)
          const result = await response.json().catch(() => ({}))
          if (!response.ok || result.success !== true || !Array.isArray(result.data)) {
            const reason = result.message || result.error || `Sales API returned HTTP ${response.status}`
            throw new Error(`Unable to load OPF numbers: ${reason}`)
          }

          records.push(...result.data.filter(
            (record: SalesOPFRecord) => record?._id && record.opfNo
          ))
          totalPages = Number(result.pagination?.totalPages) || 1
          page += 1
        } while (page <= totalPages)

        setOpfOptions(records)
        setOpfLoadError('')
        setOpfLoadStatus('loaded')
      } catch (error) {
        console.error('Unable to fetch OPF numbers from Sales:', error)
        setOpfLoadError(error instanceof Error ? error.message : 'Unable to load OPF numbers from Sales.')
        setOpfLoadStatus('error')
        setToastType('error')
        setToastMessage(error instanceof Error ? error.message : 'Unable to fetch OPF numbers from Sales')
      }
    }

    const fetchCustomerOptions = async () => {
      try {
        setCustomerOptions(await fetchSalesCustomerOptions())
      } catch (error) {
        console.error('Unable to fetch Sales customers for Delivery Challan:', error)
        setCustomerOptions([])
        setToastType('error')
        setToastMessage(error instanceof Error ? error.message : 'Unable to fetch Sales customers')
      }
    }

    const fetchProducts = async () => {
      try {
        const response = await fetch(`${API_URL}/api/products`)
        if (!response.ok) {
          throw new Error('Unable to fetch products')
        }
        const data = await response.json()
        if (!Array.isArray(data)) throw new Error('The Product API returned an invalid response.')
        setProductOptions(data)
      } catch (error) {
        console.error('Unable to fetch products for Delivery Challan:', error)
        setProductOptions([])
        setToastType('error')
        setToastMessage(error instanceof Error ? error.message : 'Unable to fetch products')
      }
    }

    void fetchOPFs()
    void fetchCustomerOptions()
    void fetchProducts()
  }, [])

  useEffect(() => {
    if (!requestedAssetId || initializedAssetId.current === requestedAssetId) return
    initializedAssetId.current = requestedAssetId

    void getAssetById(requestedAssetId)
      .then((asset: Asset) => {
        if (String(asset.status).toLowerCase() !== 'available') {
          throw new Error('This asset is no longer In Stock and cannot be dispatched.')
        }

        setSelectedAsset(asset)
        setRows([{
          ...createEmptyRow(),
          assetId: asset.id,
          productId: asset.productId || '',
          productName: asset.productName || asset.name || '',
          productModel: asset.productModel || '',
          description: asset.productDescription || asset.description || '',
          serialNumber: asset.productSerialNumber || asset.serialNumber || '',
          hsnSac: asset.hsnSac || '',
          quantity: '1',
          unitPrice: String(asset.price || 0),
          tax: String(Number.parseFloat(String(asset.gst || '')) || 0),
        }])
        setShowForm(true)
      })
      .catch((error) => {
        setToastType('error')
        setToastMessage(error instanceof Error ? error.message : 'Unable to load the selected asset.')
      })
  }, [requestedAssetId])

  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(async () => {
      try {
        setIsLoading(true)
        const query = new URLSearchParams()
        if (opfNumberFilter.trim()) query.set('opfNo', opfNumberFilter.trim())
        if (serialNumberFilter.trim()) query.set('serialNumber', serialNumberFilter.trim())
        query.set('page', String(page))
        query.set('limit', '25')
        const queryString = query.toString()
        const response = await fetch(
          `${API_URL}/api/delivery-challans${queryString ? `?${queryString}` : ''}`,
          { signal: controller.signal }
        )
        if (!response.ok) throw new Error('Unable to fetch delivery challans')
        const result = await response.json() as { data?: DeliveryChallanRecord[]; pagination?: { totalPages?: number } }
        if (!Array.isArray(result.data)) throw new Error('Invalid delivery challan response')
        setDcRows(result.data.map(mapChallanToDashboardRow))
        setTotalPages(Math.max(1, Number(result.pagination?.totalPages) || 1))
      } catch (error) {
        if (controller.signal.aborted) return
        setToastType('error')
        setToastMessage(error instanceof Error ? error.message : 'Unable to fetch delivery challans')
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }, 0)

    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [opfNumberFilter, serialNumberFilter, page])

  const contactSuggestions = useMemo(() => {
    const matchedCustomer = customerOptions.find((customer) => customer.id === form.customerId)
      || customerOptions.find((customer) => customer.name === form.customerName)
    const specificSuggestions = matchedCustomer?.contact ? [matchedCustomer.contact] : []
    return specificSuggestions
  }, [customerOptions, form.customerId, form.customerName])

  const downloadReport = async () => {
    try {
      const query = new URLSearchParams()
      if (opfNumberFilter.trim()) query.set('opfNo', opfNumberFilter.trim())
      if (serialNumberFilter.trim()) query.set('serialNumber', serialNumberFilter.trim())
      const response = await fetch(`${API_URL}/api/delivery-challans?${query}`)
      if (!response.ok) throw new Error('Unable to fetch delivery challans for the report.')
      const records = await response.json() as DeliveryChallanRecord[]
      if (!Array.isArray(records)) throw new Error('The delivery challan API returned an invalid report response.')
      const reportRows = records.map(mapChallanToDashboardRow)
      await downloadExcelReport({
        fileName: 'Delivery_Challan_Report.xlsx',
        sheetName: 'Delivery Challans',
        headers: ['DC No', 'DC Date', 'Customer Name', 'OPF Number', 'Transaction Type', 'Product', 'Serial Number', 'Quantity', 'Product Pricing', 'DC Total', 'Delivery Status'],
        rows: reportRows.map((row) => [
          row.dcNo,
          row.dcDate === 'â€”' ? '' : new Date(row.dcDate),
          row.customerName,
          row.opfNo,
          row.transactionType,
          row.product,
          row.serialNumber,
          row.quantity,
          row.items.map((item) => {
            const amount = item.quantity * item.unitPrice
            return `${item.serialNumber || item.productName}: Qty ${item.quantity} x ${row.currency} ${formatMoney(item.unitPrice)}; Tax ${formatMoney(item.tax)}%; Amount ${row.currency} ${formatMoney(amount)}`
          }).join('\n'),
          `${row.currency} ${formatMoney(row.grandTotal)}`,
          row.deliveryStatus,
        ]),
        textColumns: [0, 3, 6, 8],
        dateColumns: [1],
        wrapColumns: [2, 5, 8],
      })
    } catch (error) {
      setToastType('error')
      setToastMessage(error instanceof Error ? error.message : 'Unable to download delivery challan report')
    }
  }

  const updateFormValue = (field: keyof DeliveryChallanForm, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const renderTextField = (
    label: string,
    field: keyof DeliveryChallanForm,
    type: 'text' | 'date' | 'number' = 'text'
  ) => (
    <div key={field}>
      <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor={field}>
        {label}
      </label>
      <input
        id={field}
        min={type === 'number' ? '0' : undefined}
        step={type === 'number' ? '1' : undefined}
        type={type}
        value={form[field]}
        onChange={(event) => updateFormValue(field, event.target.value)}
        className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition placeholder:text-gray-400 focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
      />
    </div>
  )

  const updateRow = (id: string, field: keyof ProductRow, value: string) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row
        if (row.assetId && ['productId', 'productName', 'productModel', 'description', 'serialNumber', 'quantity'].includes(field)) {
          return row
        }

        let nextRow = { ...row, [field]: value }

        if (field === 'productId') {
          const selectedProduct = productOptions.find((product) => product.id === value)
          if (selectedProduct) {
            nextRow = {
              ...nextRow,
              productName: selectedProduct.productName,
              productModel: '',
              description: selectedProduct.description || '',
              hsnSac: selectedProduct.hsnSac || '',
              unitPrice: String(selectedProduct.price || ''),
              tax: String(Number.parseFloat(String(selectedProduct.gst || '')) || ''),
            }
          } else {
            nextRow = {
              ...nextRow,
              productName: '',
              productModel: '',
              description: '',
              hsnSac: '',
              unitPrice: '',
              tax: '',
            }
          }
        }

        return nextRow
      })
    )
  }

  const createOpfProductRow = (product: SalesOPFProduct, index: number, rowId = makeRowId()): ProductRow => {
    const productName = (product.productName || product.product || '').trim()
    const taxValue = String(product.tax || '').match(/\d+(?:\.\d+)?/)?.[0] || ''
    const catalogProduct = productOptions.find(
      (option) => option.productName.trim().toLowerCase() === productName.toLowerCase()
    )
    return {
      ...createEmptyRow(),
      id: rowId,
      opfProductIndex: String(index),
      productId: catalogProduct?.id || '',
      productName,
      productModel: product.productModel || '',
      description: (product.description || product.productDescription || '').trim(),
      serialNumber: product.serialNumber?.trim() || '',
      hsnSac: product.hsnSac || catalogProduct?.hsnSac || '',
      uom: product.uom || '',
      quantity: product.quantity == null ? '' : String(product.quantity),
      unitPrice: product.unitPrice == null ? '' : String(product.unitPrice),
      tax: taxValue,
      isFromOpf: true,
    }
  }

  const selectOpfProduct = (rowId: string, productIndex: string) => {
    const index = Number(productIndex)
    const product = Number.isInteger(index) ? opfProducts[index] : undefined
    if (!product) {
      setOpfProductValidationError(OPF_PRODUCT_VALIDATION_MESSAGE)
      return
    }
    setOpfProductValidationError('')
    setRows((current) => current.map((row) => row.id === rowId
      ? createOpfProductRow(product, index, row.id)
      : row))
  }

  const addRow = () => {
    if (selectedAsset) return
    setRows((prev) => [...prev, createEmptyRow()])
  }

  const removeRow = (id: string) => {
    if (selectedAsset && rows.some((row) => row.id === id && row.assetId)) return
    setRows((prev) => {
      if (prev.length === 1) {
        return [createEmptyRow()]
      }
      return prev.filter((row) => row.id !== id)
    })
  }

  const openPreview = async (row: DashboardRow, savePdf = false) => {
    setIsPreviewLoading(true)
    setToastMessage('')
    try {
      const response = await fetch(`${API_URL}/api/delivery-challans/${encodeURIComponent(row.id)}`)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Unable to load delivery challan')
      const challan = data as DeliveryChallanDocument
      setAutoSavePdfId(savePdf ? row.id : '')
      setPreviewChallan(challan)
    } catch (error) {
      setToastType('error')
      setToastMessage(error instanceof Error ? error.message : 'Unable to load delivery challan')
    } finally {
      setIsPreviewLoading(false)
    }
  }

  const resetForm = () => {
    setForm(emptyForm())
    setDispatchName('')
    setRows([createEmptyRow()])
    setOpfProducts([])
    setOpfProductsLoaded(true)
    setOpfProductValidationError('')
    setEditingDcId(null)
    setSelectedAsset(null)
    setOpfCustomerNameLocked(false)
    setOpfContactPersonLocked(false)
  }

  const openPdf = async (row: DashboardRow) => {
    if (!row.pdfUrl) {
      void openPreview(row, true)
      return
    }
    const url = new URL(row.pdfUrl, API_URL || window.location.origin).toString()

    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`Unable to download PDF (HTTP ${response.status}).`)
      const blobUrl = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = blobUrl
      link.download = `${row.dcNo.replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
    } catch (error) {
      setToastType('error')
      setToastMessage(error instanceof Error ? error.message : 'Unable to download the Delivery Challan PDF.')
    }
  }

  const retryDispatch = async (row: DashboardRow) => {
    setRetryingDispatchId(row.id)
    try {
      const response = await fetch(
        `${API_URL}/api/delivery-challans/${encodeURIComponent(row.id)}/dispatch`,
        { method: 'POST' }
      )
      const data = await response.json().catch(() => ({}))
      if (data.challan) {
        const failedRow = mapChallanToDashboardRow(data.challan as DeliveryChallanRecord)
        setDcRows((current) => current.map((item) => item.id === failedRow.id ? failedRow : item))
      }

      if (!response.ok) throw new Error(data.error || 'Unable to dispatch this Delivery Challan.')

      const dispatchedRow = mapChallanToDashboardRow(data as DeliveryChallanRecord)
      setDcRows((current) => current.map((item) => item.id === dispatchedRow.id ? dispatchedRow : item))
      setPreviewChallan({
        ...data,
        id: String(data.id || data._id || ''),
      } as DeliveryChallanDocument)
      setAutoSavePdfId(String(data.id || data._id || ''))
      setToastType('success')
      setToastMessage(`Delivery Challan ${dispatchedRow.dcNo} dispatched successfully.`)
    } catch (error) {
      setToastType('error')
      setToastMessage(error instanceof Error ? error.message : 'Unable to dispatch this Delivery Challan.')
    } finally {
      setRetryingDispatchId('')
    }
  }

  const openDCHistory = (serialNumber: string) => {
    const normalizedSerialNumber = serialNumber.trim()
    if (!normalizedSerialNumber || normalizedSerialNumber === 'â€”' || normalizedSerialNumber === '—') return
    navigate(`/inventory/dc-history/${encodeURIComponent(normalizedSerialNumber)}`)
  }

  const openEditForm = (row: DashboardRow) => {
    setEditingDcId(row.id)
    setDispatchName('')
    setOpfProducts([])
    setOpfProductsLoaded(true)
    setOpfProductValidationError('')
    setOpfCustomerNameLocked(false)
    setOpfContactPersonLocked(false)
    setForm({
      ...emptyForm(),
      customerName: row.customerName === 'â€”' ? '' : row.customerName,
      contactPerson: row.contactPerson === 'â€”' ? '' : row.contactPerson,
      status: row.status,
    })
    void (async () => {
      try {
        const response = await fetch(`${API_URL}/api/delivery-challans/${encodeURIComponent(row.id)}`)
        if (!response.ok) throw new Error('Unable to load delivery challan')
        const challan = await response.json() as DeliveryChallanRecord
        const selectedOpf = opfOptions.find((opf) => opf._id === challan.opfId)
          || opfOptions.find((opf) => opf.opfNo?.toLowerCase() === challan.opfNo?.toLowerCase())
        const opfId = challan.opfId || selectedOpf?._id || ''
        let editOpfProducts: SalesOPFProduct[] = []

        if (opfId) {
          setOpfProductsLoaded(false)
          const opfResponse = await fetch(`${SALES_API_URL}/opf/inventory-options/${encodeURIComponent(opfId)}`)
          const opfResult = await opfResponse.json().catch(() => ({}))
          if (!opfResponse.ok || opfResult.success !== true || !opfResult.data) {
            throw new Error(opfResult.message || 'Unable to load products for the selected OPF.')
          }
          const opfDetails = opfResult.data as SalesOPFDetails
          editOpfProducts = Array.isArray(opfDetails.products) && opfDetails.products.length > 0
            ? opfDetails.products
            : [opfDetails]
          setOpfProducts(editOpfProducts)
          setOpfProductsLoaded(true)
        } else {
          setOpfProductsLoaded(!challan.opfNo)
          if (challan.opfNo) setOpfProductValidationError(OPF_PRODUCT_VALIDATION_MESSAGE)
        }

        setDispatchName(challan.dispatchName || '')
        setForm({
          dcDate: challan.dcDate ? String(challan.dcDate).slice(0, 10) : new Date().toISOString().slice(0, 10),
          opfId,
          opfNo: challan.opfNo || '',
          transactionType: challan.transactionType || '',
          customerName: challan.customerName || '',
          customerId: challan.customerId || '',
          contactPerson: challan.contactPerson || '',
          accountManager: challan.accountManager || '',
          poNo: challan.poNo || '',
          poDate: challan.poDate ? String(challan.poDate).slice(0, 10) : '',
          despatchDocumentNo: challan.despatchDocumentNo || '',
          dcType: challan.dcType || '',
          validityInDays: challan.validityInDays == null ? '' : String(challan.validityInDays),
          deliveryInDays: challan.deliveryInDays == null ? '' : String(challan.deliveryInDays),
          expectedClosure: challan.expectedClosure ? String(challan.expectedClosure).slice(0, 10) : '',
          currency: challan.currency || '',
          dispatchedThrough: challan.dispatchedThrough || '',
          destination: challan.destination || '',
          returnDate: challan.returnDate ? String(challan.returnDate).slice(0, 10) : '',
          deliveryNote: challan.deliveryNote || '',
          status: challan.status === 'Close' ? 'Close' : 'Open',
        })
        const editRows = (Array.isArray(challan.items) ? challan.items : []).map((item) => {
          const productName = item.productName || ''
          const opfProductIndex = editOpfProducts.findIndex((product) =>
            (product.productName || product.product || '').trim().toLowerCase() === productName.trim().toLowerCase()
          )
          return {
            id: makeRowId(),
            productId: item.productId || '',
            opfProductIndex: opfProductIndex >= 0 ? String(opfProductIndex) : undefined,
            productName,
            productModel: item.productModel || '',
            description: item.description || '',
            serialNumber: item.serialNumber || '',
            hsnSac: item.hsnSac || '',
            quantity: String(item.quantity ?? ''),
            uom: item.uom || '',
            unitPrice: String(item.unitPrice ?? ''),
            tax: String(item.tax ?? ''),
            isFromOpf: Boolean(challan.opfNo),
            assetId: item.assetId || undefined,
          }
        })
        if (challan.opfNo && editRows.some((item) => item.opfProductIndex === undefined)) {
          setOpfProductValidationError(OPF_PRODUCT_VALIDATION_MESSAGE)
        }
        setRows(editRows)
      } catch (error) {
        setOpfProductsLoaded(false)
        setToastType('error')
        setToastMessage(error instanceof Error ? error.message : 'Unable to load delivery challan')
      }
    })()
    setShowForm(true)
  }

  const handleOpfChange = async (opfId: string) => {
    const fetchSequence = ++opfFetchSequence.current
    const selectedOpf = opfOptions.find((opf) => opf._id === opfId)
    setForm((prev) => ({
      ...prev,
      opfId: selectedOpf?._id || '',
      opfNo: selectedOpf?.opfNo || opfId,
      transactionType: selectedOpf?.transactionType || '',
      customerName: '',
      customerId: '',
      contactPerson: '',
      poNo: '',
      poDate: '',
    }))
    setOpfProducts([])
    setOpfProductsLoaded(!opfId)
    setOpfProductValidationError('')
    if (!selectedAsset) setRows([createEmptyRow()])
    setOpfCustomerNameLocked(Boolean(opfId))
    setOpfContactPersonLocked(Boolean(opfId))
    if (!selectedOpf) return

    try {
      const response = await fetch(`${SALES_API_URL}/opf/inventory-options/${encodeURIComponent(selectedOpf._id)}`)
      const result = await response.json().catch(() => ({}))
      if (!response.ok || result.success !== true || !result.data) {
        const reason = result.message || result.error || `Sales API returned HTTP ${response.status}`
        throw new Error(`Unable to fetch the selected OPF details: ${reason}`)
      }

      if (fetchSequence !== opfFetchSequence.current) return

      const opf = result.data as SalesOPFDetails
      const transactionType = opf.transactionType
        || (opf.quotationType === 'rent' ? 'Rent' : opf.quotationType === 'sold' ? 'Sold' : '')
      if (!transactionType) {
        throw new Error('The selected OPF has no structured Rent/Sold transaction type.')
      }
      const selectedProducts = Array.isArray(opf.products) && opf.products.length > 0
        ? opf.products
        : [opf]
      setOpfProducts(selectedProducts)
      setOpfProductsLoaded(true)
      const customerName = opf.customerName?.trim() || ''
      const matchedCustomer = customerOptions.find((customer) => customer.id === opf.customerId)
        || customerOptions.find((customer) => customer.name.toLowerCase() === customerName.toLowerCase())
      const contactPerson = opf.contactPerson?.trim() || ''
      setForm((prev) => ({
        ...prev,
        customerName,
        customerId: opf.customerId || matchedCustomer?.id || '',
        contactPerson,
        poNo: opf.customerPONo?.trim() || '',
        poDate: opf.customerPODate ? String(opf.customerPODate).slice(0, 10) : '',
      }))
      setForm((prev) => ({ ...prev, transactionType }))
      if (selectedAsset) {
        const selectedProductIndex = selectedProducts.findIndex((product) =>
          (product.productName || product.product || '').trim().toLowerCase()
            === (selectedAsset.productName || selectedAsset.name || '').trim().toLowerCase()
        )
        if (selectedProductIndex < 0) {
          setOpfProductValidationError(OPF_PRODUCT_VALIDATION_MESSAGE)
          return
        }
        const selectedProduct = selectedProducts[selectedProductIndex]
        setOpfProductValidationError('')
        setRows((current) => current.map((row) => row.assetId === selectedAsset.id ? {
          ...row,
          opfProductIndex: String(selectedProductIndex),
          unitPrice: selectedProduct.unitPrice == null ? row.unitPrice : String(selectedProduct.unitPrice),
          tax: String(selectedProduct.tax || '').match(/\d+(?:\.\d+)?/)?.[0] || row.tax,
        } : row))
      } else {
        setRows(selectedProducts.map((product, index) => createOpfProductRow(product, index)))
      }

      if (!customerName || !contactPerson) {
        setToastType('info')
        setToastMessage('The selected OPF is missing customer or contact information.')
      }
    } catch (error) {
      if (fetchSequence !== opfFetchSequence.current) return
      console.error('Unable to fetch selected OPF details from Sales:', error)
      setOpfProductsLoaded(false)
      setToastType('error')
      setToastMessage(error instanceof Error ? error.message : 'Unable to fetch the selected OPF details from Sales')
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()

    if (!form.customerName.trim()) {
      setToastType('error')
      setToastMessage('Customer name is required.')
      return
    }
    if (selectedAsset && !form.transactionType) {
      setToastType('error')
      setToastMessage('Select an eligible Rent or Sold OPF before dispatching this asset.')
      return
    }
    if ((form.opfId || form.opfNo) && !opfProductsLoaded) {
      setToastType('error')
      setToastMessage('Unable to verify products for the selected OPF. Select the OPF again and retry.')
      return
    }
    if (form.dispatchedThrough === 'Person' && !dispatchName.trim()) {
      setToastType('error')
      setToastMessage('Person Name is required when Despatched Through is Person.')
      return
    }

    const validRows = rows.filter((row) => row.productId || row.productName.trim())
    if (!validRows.length) {
      setToastType('error')
      setToastMessage('Add at least one product row.')
      return
    }

    if (form.opfId || form.opfNo) {
      const hasInvalidOpfProduct = validRows.some((row) => {
        const index = Number(row.opfProductIndex)
        const opfProduct = Number.isInteger(index) ? opfProducts[index] : undefined
        const opfProductName = (opfProduct?.productName || opfProduct?.product || '').trim().toLowerCase()
        return !opfProduct || opfProductName !== row.productName.trim().toLowerCase()
      })
      if (hasInvalidOpfProduct) {
        setOpfProductValidationError(OPF_PRODUCT_VALIDATION_MESSAGE)
        setToastType('error')
        setToastMessage(OPF_PRODUCT_VALIDATION_MESSAGE)
        return
      }
    }
    setOpfProductValidationError('')

    for (const row of validRows) {
      if (!row.productName.trim()) {
        setToastType('error')
        setToastMessage('Please select a product for each row.')
        return
      }
      if (!row.quantity || Number(row.quantity) <= 0) {
        setToastType('error')
        setToastMessage('Quantity must be greater than 0 for each product.')
        return
      }
    }

    try {
      setIsSubmitting(true)
      let selectedCustomer = customerOptions.find((customer) => customer.id === form.customerId)
      if (!selectedCustomer && form.customerId) {
        const latestCustomers = await fetchSalesCustomerOptions()
        setCustomerOptions(latestCustomers)
        selectedCustomer = latestCustomers.find((customer) => customer.id === form.customerId)
      }
      if (form.customerId && !selectedCustomer) {
        throw new Error('Unable to load the selected customer details from Sales.')
      }
      selectedCustomer ||= customerOptions.find(
        (customer) => customer.name.toLowerCase() === form.customerName.trim().toLowerCase()
      )

      const payload = {
        requestId: requestId.current || (requestId.current = ((typeof window.crypto?.randomUUID === 'function') ? window.crypto.randomUUID() : ('dc-' + Date.now() + '-' + Math.random().toString(36).slice(2)))),
        dcDate: form.dcDate,
        opfId: form.opfId || opfOptions.find((opf) => opf.opfNo === form.opfNo)?._id || '',
        opfNo: form.opfNo,
        transactionType: form.transactionType,
        dispatchName: dispatchName.trim(),
        customerName: form.customerName,
        customerId: selectedCustomer?.id || form.customerId,
        customer: selectedCustomer ? mapCustomerToChallanCustomer(selectedCustomer) : {},
        contactPerson: form.contactPerson,
        accountManager: form.accountManager,
        poNo: form.poNo,
        poDate: form.poDate || null,
        despatchDocumentNo: form.despatchDocumentNo,
        dcType: form.dcType,
        validityInDays: form.validityInDays ? Number(form.validityInDays) : null,
        deliveryInDays: form.deliveryInDays ? Number(form.deliveryInDays) : null,
        expectedClosure: form.expectedClosure || null,
        currency: form.currency,
        dispatchedThrough: form.dispatchedThrough,
        destination: form.destination,
        returnDate: form.returnDate || null,
        deliveryNote: form.deliveryNote,
        status: form.status,
        items: validRows.map((row) => ({
          productId: row.productId,
          productName: row.productName,
          productModel: row.productModel,
          description: row.description,
          serialNumber: row.serialNumber,
          assetId: row.assetId || '',
          hsnSac: row.hsnSac,
          quantity: Number(row.quantity),
          uom: row.uom,
          unitPrice: Number(row.unitPrice || 0),
          tax: Number(row.tax || 0),
        })),
      }

      const response = await fetch(
        `${API_URL}/api/delivery-challans${editingDcId ? `/${encodeURIComponent(editingDcId)}` : ''}`,
        {
        method: editingDcId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        }
      )

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        if (data.error === OPF_PRODUCT_VALIDATION_MESSAGE) {
          setOpfProductValidationError(OPF_PRODUCT_VALIDATION_MESSAGE)
        }
        if (data.challan) {
          const savedChallan = data.challan as DeliveryChallanRecord
          const savedRow = mapChallanToDashboardRow(savedChallan)
          setDcRows((prev) => [savedRow, ...prev.filter((row) => row.id !== savedRow.id)])
          setShowForm(false)
          resetForm()
        }
        throw new Error(data.error || 'Unable to save delivery challan')
      }

      const savedRow = mapChallanToDashboardRow(data)

      setDcRows((prev) => {
        if (editingDcId) {
          return prev.map((row) => (row.id === editingDcId ? savedRow : row))
        }
        return [savedRow, ...prev]
      })

      setToastType('success')
      setToastMessage(`Delivery challan ${savedRow.dcNo} saved successfully.`)
      setShowForm(false)
      const savedChallanId = String(data.id || data._id || '')
      setPreviewChallan({ ...data, id: savedChallanId } as DeliveryChallanDocument)
      setAutoSavePdfId(savedChallanId)
      requestId.current = ''
      resetForm()
    } catch (error) {
      if (error instanceof Error && error.message === OPF_PRODUCT_VALIDATION_MESSAGE) {
        setOpfProductValidationError(OPF_PRODUCT_VALIDATION_MESSAGE)
      }
      setToastType('error')
      setToastMessage(error instanceof Error ? error.message : 'Unable to save delivery challan.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const renderDashboard = () => (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl font-serif font-bold text-gray-900 mb-2">DC Register</h1>
        </div>
      </div>

      <div className="grid grid-cols-1 items-end gap-3 rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <TextField
          label="OPF Number"
          size="small"
          value={opfNumberFilter}
          onChange={(event) => { setOpfNumberFilter(event.target.value); setPage(1) }}
          sx={{ width: '100%' }}
        />
        <TextField
          label="Serial Number"
          size="small"
          value={serialNumberFilter}
          onChange={(event) => { setSerialNumberFilter(event.target.value); setPage(1) }}
          sx={{ width: '100%' }}
        />
        <button
          type="button"
          onClick={() => void downloadReport()}
          className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0B1F33] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#06283D] sm:w-auto"
        >
          <Download className="h-4 w-4" />
          Download Report
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E7E3DA] bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-[1560px] w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#0B1F33] bg-[#0B1F33]">
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-white">DC Number</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-white">DC Date</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-white">Customer</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-white">OPF Number</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-white">Transaction</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-white">Product</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-white">Serial Number</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right text-[10px] font-bold uppercase tracking-[0.12em] text-white">Qty</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-white">Product Pricing</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right text-[10px] font-bold uppercase tracking-[0.12em] text-white">DC Total</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-white">Delivery Status</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-white">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td className="px-4 py-8 text-center text-sm text-gray-500" colSpan={12}>
                    Loading delivery challans...
                  </td>
                </tr>
              ) : dcRows.length === 0 ? (
                <tr>
                  <td className="px-4 py-8 text-center text-sm text-gray-500" colSpan={12}>
                    No delivery challans found.
                  </td>
                </tr>
              ) : dcRows.map((row) => {
                const serialNumbers = getRowSerialNumbers(row)
                return (
                  <tr key={row.id} className="border-b border-[#F3EFE8] last:border-b-0 hover:bg-[#FAF8F4]">
                    <td className="whitespace-nowrap px-3 py-2 text-[13px] font-semibold text-[#06283D]">{row.dcNo}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-[13px] text-gray-700">{row.dcDate}</td>
                    <td className="px-3 py-2 text-[13px] text-gray-700">{row.customerName}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-[13px] text-gray-700">{row.opfNo}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-[13px] text-gray-700">{row.transactionType || 'â€”'}</td>
                    <td className="px-3 py-2 text-[13px] text-gray-700">{row.product}</td>
                    <td className="px-3 py-2 text-[13px]">
                      {serialNumbers.length > 0 ? (
                        <div className="flex flex-wrap gap-x-2 gap-y-1">
                          {serialNumbers.map((serialNumber, index) => (
                            <button
                              key={`${serialNumber}-${index}`}
                              type="button"
                              onClick={() => openDCHistory(serialNumber)}
                              aria-label={`View DC history for ${serialNumber}`}
                              className="font-medium text-[#0B63E5] underline-offset-2 hover:text-[#06283D] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B63E5] focus-visible:ring-offset-2"
                            >
                              {serialNumber}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-gray-500">{row.serialNumber}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right text-[13px] text-gray-700">{row.quantity}</td>
                    <td className="px-3 py-2 text-[12px] text-gray-700">
                      <div className="space-y-1">
                        {row.items.map((item, index) => (
                          <div key={`${item.serialNumber || item.productName}-${index}`} className="whitespace-nowrap">
                            <span className="font-medium">{item.serialNumber || item.productName}</span>
                            {`: Qty ${item.quantity} × ${row.currency} ${formatMoney(item.unitPrice)}; Tax ${formatMoney(item.tax)}%; Amount ${row.currency} ${formatMoney(item.quantity * item.unitPrice)}`}
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right text-[13px] font-semibold text-gray-700">{row.currency} {formatMoney(row.grandTotal)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-[13px]">
                      <span className="inline-flex rounded-full bg-[#EAF1F6] px-2 py-0.5 text-[11px] font-semibold text-[#06283D]">{row.deliveryStatus}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void openPreview(row)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#06283D] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B1F33]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(row)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#B8C9D6] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#06283D] transition hover:bg-[#EFF6FB]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => openPdf(row)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#B8C9D6] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#06283D] transition hover:bg-[#EFF6FB]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!isLoading && dcRows.length > 0 && (
          <div className="flex items-center justify-between border-t border-[#E7E3DA] bg-white px-4 py-3 text-sm text-gray-600">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="rounded-md border border-[#D9D3C7] px-3 py-1 text-[#06283D] disabled:opacity-40">Previous</button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} className="rounded-md border border-[#D9D3C7] px-3 py-1 text-[#06283D] disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )

  const renderForm = () => (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="mb-0 text-3xl font-serif font-bold text-gray-900 sm:text-4xl">
            Delivery Challan
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowForm(false)
            resetForm()
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-[#D9D3C7] bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-[#F7F5F0]"
        >
          <RotateCcw className="h-4 w-4" />
          Back to Dashboard
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.16em] text-gray-600">
            <User className="h-4 w-4" />
            Delivery Challan Details
          </div>

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="dcDate">
                DC Date
              </label>
              <input
                id="dcDate"
                type="date"
                value={form.dcDate}
                onChange={(event) => updateFormValue('dcDate', event.target.value)}
                className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="opfNo">
                OPF No
              </label>
              <select
                id="opfNo"
                value={form.opfId || opfOptions.find((opf) => opf.opfNo === form.opfNo)?._id || form.opfNo}
                onChange={(event) => void handleOpfChange(event.target.value)}
                aria-invalid={Boolean(opfProductValidationError)}
                className={`w-full rounded-xl border bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE] ${opfProductValidationError ? 'border-red-500' : 'border-[#D9D3C7]'}`}
              >
                <option value="">Select OPF No</option>
                {form.opfNo && !opfOptions.some((opf) => opf.opfNo === form.opfNo) && (
                  <option value={form.opfNo}>{form.opfNo}</option>
                )}
                {opfOptions.map((opf) => (
                  <option key={opf._id} value={opf._id}>
                    {opf.opfNo}
                  </option>
                ))}
                {opfLoadStatus === 'loading' && <option disabled>Loading OPF numbers...</option>}
                {opfLoadStatus === 'loaded' && opfOptions.length === 0 && (
                  <option disabled>No OPF numbers available</option>
                )}
                {opfLoadStatus === 'error' && <option disabled>{opfLoadError || 'Unable to load OPF numbers'}</option>}
              </select>
              {opfProductValidationError && (
                <p className="mt-1.5 text-sm text-red-600" role="alert">{opfProductValidationError}</p>
              )}
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="transactionType">
                Transaction Type
              </label>
              <input
                id="transactionType"
                value={form.transactionType}
                readOnly
                placeholder="Set by selected OPF"
                className="w-full rounded-xl border border-[#D9D3C7] bg-gray-50 px-3 py-2.5 text-sm text-gray-800 outline-none"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="customerName">
                Customer Name <span className="text-red-500">*</span>
              </label>
              <select
                id="customerName"
                required
                disabled={Boolean(form.opfNo) || opfCustomerNameLocked}
                value={
                  form.customerId
                  || customerOptions.find((customer) => customer.name === form.customerName)?.id
                  || form.customerName
                }
                onChange={(event) => {
                  const selectedCustomer = customerOptions.find((customer) => customer.id === event.target.value)
                  setForm((previous) => ({
                    ...previous,
                    customerName: selectedCustomer?.name || event.target.value,
                    customerId: selectedCustomer?.id || '',
                  }))
                }}
                className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
              >
                <option value="">Select customer</option>
                {form.customerName && !customerOptions.some(
                  (customer) => customer.id === form.customerId || customer.name === form.customerName
                ) && (
                  <option value={form.customerId || form.customerName}>{form.customerName}</option>
                )}
                {customerOptions.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="contactPerson">
                Contact Person
              </label>
              <input
                id="contactPerson"
                list="contact-person-options"
                disabled={Boolean(form.opfNo) || opfContactPersonLocked}
                value={form.contactPerson}
                onChange={(event) => updateFormValue('contactPerson', event.target.value)}
                className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
              />
              <datalist id="contact-person-options">
                {contactSuggestions.map((contact) => (
                  <option key={contact} value={contact} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="poNo">
                PO No
              </label>
              <input
                id="poNo"
                readOnly={Boolean(form.opfNo)}
                value={form.poNo}
                onChange={(event) => updateFormValue('poNo', event.target.value)}
                className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="poDate">
                PO Closure Date
              </label>
              <input
                id="poDate"
                type="date"
                readOnly
                value={form.poDate}
                className="w-full rounded-xl border border-[#D9D3C7] bg-gray-50 px-3 py-2.5 text-sm text-gray-800 outline-none"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="dcType">
                DC Type
              </label>
              <select
                id="dcType"
                value={form.dcType}
                onChange={(event) => updateFormValue('dcType', event.target.value)}
                className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
              >
                <option value="">Select DC Type</option>
                <option value="Returnable">Returnable</option>
                <option value="Non Returnable">Non Returnable</option>
              </select>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="dispatchedThrough">
                Despatched Through
              </label>
              <select
                id="dispatchedThrough"
                value={form.dispatchedThrough}
                onChange={(event) => {
                  setDispatchName('')
                  updateFormValue('dispatchedThrough', event.target.value)
                }}
                className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
              >
                <option value="">Select Despatched Through</option>
                <option value="Person">Person</option>
                <option value="Courier">Courier</option>
              </select>
            </div>
            {form.dispatchedThrough && (
              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="dispatchName">
                  {form.dispatchedThrough === 'Person' ? 'Person Name' : 'Courier Name'}
                </label>
                <input
                  id="dispatchName"
                  type="text"
                  required={form.dispatchedThrough === 'Person'}
                  value={dispatchName}
                  onChange={(event) => setDispatchName(event.target.value)}
                  className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
                />
              </div>
            )}
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="status">
                Status
              </label>
              <select
                id="status"
                value={form.status}
                onChange={(event) => updateFormValue('status', event.target.value)}
                className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
              >
                <option value="Open">Open</option>
                <option value="Close">Close</option>
              </select>
            </div>
            <div className="sm:col-span-2 xl:col-span-3">
              <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="deliveryNote">
                Delivery Note
              </label>
              <textarea
                id="deliveryNote"
                rows={3}
                value={form.deliveryNote}
                onChange={(event) => updateFormValue('deliveryNote', event.target.value)}
                className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.16em] text-gray-600">
              <Package className="h-4 w-4" />
              Product Details
            </div>
            {!selectedAsset && <button
              type="button"
              onClick={addRow}
              aria-label="Add product row"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-green-600 text-white shadow-sm transition hover:bg-green-700"
            >
              <Plus className="h-5 w-5" />
            </button>}
          </div>

          <div className="space-y-4">
            {rows.map((row, index) => (
              <div key={row.id} className="rounded-xl border border-[#EEE9E2] bg-[#F9F7F3] p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-500">
                    Product {index + 1}
                  </span>
                  {rows.length > 1 && !row.assetId && (
                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">
                      Product <span className="text-red-500">*</span>
                    </label>
                    {row.assetId ? (
                      <input
                        value={row.productName}
                        readOnly
                        className="w-full rounded-xl border border-[#D9D3C7] bg-gray-50 px-3 py-2.5 text-sm text-gray-800 outline-none"
                      />
                    ) : form.opfId || form.opfNo ? (
                      <select
                        value={row.opfProductIndex || ''}
                        disabled={!opfProductsLoaded}
                        onChange={(event) => selectOpfProduct(row.id, event.target.value)}
                        className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE] disabled:bg-gray-50"
                      >
                        <option value="">Select OPF product</option>
                        {opfProducts.map((product, index) => (
                          <option key={`${index}-${product.productName || product.product}`} value={String(index)}>
                            {product.productName || product.product}
                          </option>
                        ))}
                      </select>
                    ) : row.isFromOpf ? (
                      <input
                        value={row.productName}
                        onChange={(event) => updateRow(row.id, 'productName', event.target.value)}
                        className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
                      />
                    ) : (
                      <select
                        value={row.productId}
                        onChange={(event) => updateRow(row.id, 'productId', event.target.value)}
                        className="w-full rounded-xl border border-[#D9D3C7] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]"
                      >
                        <option value="">Select product</option>
                        {productOptions.map((product) => (
                          <option key={product.id} value={product.id}>
                            {product.productName}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">
                      Description
                    </label>
                    <input
                      value={row.description}
                      onChange={(event) => updateRow(row.id, 'description', event.target.value)}
                      readOnly={Boolean(row.assetId)}
                      placeholder="Description"
                      className={`w-full rounded-xl border border-[#D9D3C7] px-3 py-2.5 text-sm text-gray-800 outline-none transition placeholder:text-gray-400 ${row.assetId ? 'bg-gray-50' : 'bg-white focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]'}`}
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">
                      Product Model
                    </label>
                    <input
                      value={row.productModel}
                      onChange={(event) => updateRow(row.id, 'productModel', event.target.value)}
                      readOnly={Boolean(row.assetId)}
                      placeholder="Product Model"
                      className={`w-full rounded-xl border border-[#D9D3C7] px-3 py-2.5 text-sm text-gray-800 outline-none transition placeholder:text-gray-400 ${row.assetId ? 'bg-gray-50' : 'bg-white focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]'}`}
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">
                      Serial Number
                    </label>
                    <input
                      value={row.serialNumber}
                      onChange={(event) => updateRow(row.id, 'serialNumber', event.target.value)}
                      readOnly={Boolean(row.assetId)}
                      placeholder="Serial Number"
                      className={`w-full rounded-xl border border-[#D9D3C7] px-3 py-2.5 text-sm text-gray-800 outline-none transition placeholder:text-gray-400 ${row.assetId ? 'bg-gray-50' : 'bg-white focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]'}`}
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">
                      Quantity <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={row.quantity}
                      onChange={(event) => updateRow(row.id, 'quantity', event.target.value)}
                      readOnly={row.isFromOpf || Boolean(row.assetId)}
                      placeholder="0"
                      className={`w-full rounded-xl border border-[#D9D3C7] px-3 py-2.5 text-sm text-gray-800 outline-none transition placeholder:text-gray-400 ${row.isFromOpf || row.assetId ? 'bg-gray-50' : 'bg-white focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]'}`}
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">
                      Unit Price
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.unitPrice}
                      onChange={(event) => updateRow(row.id, 'unitPrice', event.target.value)}
                      readOnly={row.isFromOpf}
                      placeholder="0.00"
                      className={`w-full rounded-xl border border-[#D9D3C7] px-3 py-2.5 text-sm text-gray-800 outline-none transition placeholder:text-gray-400 ${row.isFromOpf ? 'bg-gray-50' : 'bg-white focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]'}`}
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">
                      Tax
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.tax}
                      onChange={(event) => updateRow(row.id, 'tax', event.target.value)}
                      readOnly={row.isFromOpf}
                      placeholder="0"
                      className={`w-full rounded-xl border border-[#D9D3C7] px-3 py-2.5 text-sm text-gray-800 outline-none transition placeholder:text-gray-400 ${row.isFromOpf ? 'bg-gray-50' : 'bg-white focus:border-[#06283D] focus:ring-2 focus:ring-[#DDE7EE]'}`}
                    />
                  </div>
                  <div className="flex items-end pb-0.5">
                    {!selectedAsset && <button
                      type="button"
                      aria-label="Add another product row"
                      onClick={addRow}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-green-600 text-white shadow-sm transition hover:bg-green-700"
                    >
                      <Plus className="h-5 w-5" />
                    </button>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4 rounded-2xl border border-[#E7E3DA] bg-white p-6 shadow-sm md:flex-row md:items-center md:justify-end">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={resetForm}
              disabled={Boolean(selectedAsset)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#D9D3C7] bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-[#F7F5F0]"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-xl bg-[#06283D] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0B3A53] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <span className="inline-flex items-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  Saving...
                </span>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Submit
                </>
              )}
            </button>
          </div>
        </div>
      </form>

    </div>
  )

  return (
    <div className="space-y-6">
      {previewChallan ? (
        <DeliveryChallanPreview
          challan={previewChallan}
          autoSavePdf={autoSavePdfId === previewChallan.id && !previewChallan.pdfUrl}
          onPdfSaved={(pdfUrl) => {
            setAutoSavePdfId('')
            setPreviewChallan((current) => current
              ? { ...current, pdfUrl }
              : current)
            setDcRows((current) => current.map((row) => row.id === previewChallan.id
              ? { ...row, pdfUrl }
              : row))
          }}
          onBack={() => {
            setPreviewChallan(null)
            setAutoSavePdfId('')
          }}
        />
      ) : showForm ? (
        renderForm()
      ) : (
        renderDashboard()
      )}
      {isPreviewLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" role="status">
          <div className="rounded-xl bg-white px-5 py-4 text-sm font-medium text-gray-700 shadow-lg">
            Loading Delivery Challan...
          </div>
        </div>
      )}
      {toastMessage && (
        <Toast
          message={toastMessage}
          type={toastType}
          duration={3000}
          onClose={() => setToastMessage('')}
        />
      )}
    </div>
  )
}
