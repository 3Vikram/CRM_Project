'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Minus, Plus, RefreshCcw } from 'lucide-react'
import { Toast } from '@/sales/components/toast'
import { CenterToast } from '@/sales/components/CenterToast'
import { fetchLeadById, updateLead, type LeadRecord } from '@/sales/lib/leadApi'
import { fetchCustomers, type CustomerApiRecord } from '@/sales/lib/customerApi'
import { clearApiCache } from '@/sales/lib/apiCache'
import { getAuthHeaders } from '@/sales/lib/apiAuth'
import { groupQuotationProducts, withQuotationProductBoundaries } from '@/sales/lib/quotationProductGroups'
import { FieldError } from '@/sales/components/FieldError'
import QuotationProductsEditor, {
  type InventoryProductOption,
} from '@/sales/components/QuotationProductsEditor'

const taxOptions = [
  '--Select--',
  'CGST + SGST 5%',
  'IGST 5%',
  'CGST + SGST 12%',
  'IGST 12%',
  'CGST + SGST 18%',
  'IGST 18%',
  'CGST + SGST 28%',
  'IGST 28%',
  'EGT 0%',
]

const normalizeQuotationTax = (value: string | number | undefined) => {
  const taxValue = String(value ?? '').trim()
  if (!taxValue || taxOptions.includes(taxValue)) return taxValue

  const match = taxValue.match(/(\d+(?:\.\d+)?)/)
  if (!match) return taxValue

  const taxType = /\bIGST\b/i.test(taxValue)
    ? 'IGST'
    : /\bEGT\b/i.test(taxValue)
      ? 'EGT'
      : 'CGST + SGST'
  const option = `${taxType} ${Number(match[1])}%`
  return taxOptions.includes(option) ? option : taxValue
}

const initialForm = {
  customerId: '',
  customerName: '',
  contactPerson: '',
  email: '',
  mobile: '',
  subject: '',
  serviceName: '',
  serviceCost: '',
  serviceTax: '',
  freightName: '',
  freightCost: '',
  freightTax: '',
  dollarInRupee: '',
  wht: '',
  partnerMargin: '',
  currency: '',
  validity: '',
  delivery: '',
  payment: '',
  expectedClosure: '',
  note: '',
  enterpriseQuot: 'No',
  addressRequired: false,
  signatureRequired: false,
}

type LineItemDocument = {
  fileName?: string
  filePath?: string
}

interface InventoryProduct {
  id?: string
  _id?: string
  productName: string
  description?: string
  price?: number
  hsnSac?: string
  gst?: string
  isActive?: boolean
}

type QuotationProductDraft = {
  id: string
  inventoryProductId: string
  productName: string
  sbu: string
  productDescription: string
  hsnSac: string
  uom: string
  quantity: string
  expectedVendorPrice: string
  unitPrice: string
  tax: string
  orOption: 'Yes' | 'No'
  lineItems?: LineItemDocument | string
}

const createEmptyProduct = (): QuotationProductDraft => ({
  id: `product-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  inventoryProductId: '',
  productName: '',
  sbu: '',
  productDescription: '',
  hsnSac: '',
  uom: '',
  quantity: '',
  expectedVendorPrice: '',
  unitPrice: '',
  tax: '',
  orOption: 'No',
  lineItems: undefined,
})

const createProductRows = (products: NonNullable<LeadRecord['products']> = []) => {
  const savedProducts = withQuotationProductBoundaries(products)
  const rows: QuotationProductDraft[] = savedProducts.map((product, index) => {
    return {
      id: `saved-product-${index}-${Math.random().toString(36).slice(2, 8)}`,
      inventoryProductId: product.inventoryProductId || '',
      productName: product.productName || '',
      sbu: product.sbu || '',
      productDescription: product.productDescription || '',
      hsnSac: product.hsnSac || '',
      uom: product.uom || '',
      quantity: product.quantity === undefined || product.quantity === null ? '' : String(product.quantity),
      expectedVendorPrice: product.expectedVendorPrice === undefined || product.expectedVendorPrice === null ? '' : String(product.expectedVendorPrice),
      unitPrice: product.unitPrice === undefined || product.unitPrice === null ? '' : String(product.unitPrice),
      tax: product.tax || '',
      orOption: product.orOption,
      lineItems: product.lineItems,
    }
  })

  if (rows.length === 0) rows.push(createEmptyProduct())
  return rows
}

export default function QuotationEditPage() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const [form, setForm] = useState(initialForm)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [toast, setToast] = useState<string | null>(null)
  const [successDestination, setSuccessDestination] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [returnType, setReturnType] = useState<'rent' | 'sold'>('rent')
  const [customers, setCustomers] = useState<CustomerApiRecord[]>([])
  const [productRows, setProductRows] = useState<QuotationProductDraft[]>(() => createProductRows())
  const [inventoryProducts, setInventoryProducts] = useState<InventoryProduct[]>([])
  const [isLoadingProducts, setIsLoadingProducts] = useState(false)
  const [productLoadError, setProductLoadError] = useState('')
  const [productSearch, setProductSearch] = useState('')
  const [openProductDropdownId, setOpenProductDropdownId] = useState<string | null>(null)
  const [openTaxDropdownId, setOpenTaxDropdownId] = useState<string | null>(null)
  const [taxSearch, setTaxSearch] = useState('')
  const taxDropdownRef = useRef<HTMLDivElement | null>(null)
  const productDropdownRefs = useRef(new Map<string, HTMLDivElement>())

  useEffect(() => {
    const loadCustomers = async () => {
      try {
        const response = await fetchCustomers({ limit: 100, fresh: true })
        setCustomers(response.data || [])
      } catch (error) {
        console.error('Unable to load quotation customers:', error)
        setToast('Unable to load customers')
      }
    }
    void loadCustomers()
  }, [])

  useEffect(() => {
    const loadInventoryProducts = async () => {
      setIsLoadingProducts(true)
      setProductLoadError('')
      try {
        const response = await fetch('/api/quotations/inventory-products', { headers: getAuthHeaders() })
        const result: unknown = await response.json().catch(() => null)
        if (!response.ok) {
          const errorBody = result as { error?: unknown; message?: unknown } | null
          const message = typeof errorBody?.message === 'string'
            ? errorBody.message
            : typeof errorBody?.error === 'string'
              ? errorBody.error
              : `Unable to fetch Inventory products (${response.status}).`
          throw new Error(message)
        }
        if (!Array.isArray(result)) throw new Error('Inventory returned an invalid product list.')
        setInventoryProducts((result as InventoryProduct[]).filter((product) => product.isActive !== false && product.productName))
      } catch (error) {
        console.error('Unable to load Inventory quotation products:', error)
        setProductLoadError(error instanceof Error ? error.message : 'Unable to fetch Inventory products.')
        setInventoryProducts([])
      } finally {
        setIsLoadingProducts(false)
      }
    }

    void loadInventoryProducts()
  }, [])

  useEffect(() => {
    if (form.customerId || !form.customerName || customers.length === 0) return
    const customer = customers.find((item) => (item.companyName || item.customerName || '') === form.customerName)
    if (!customer) return
    const contact = customer.contacts?.[0]
    setForm((prev) => ({
      ...prev,
      customerId: customer._id,
      contactPerson: contact?.name || prev.contactPerson,
      email: contact?.email || prev.email,
      mobile: contact?.phone || prev.mobile,
    }))
  }, [customers, form.customerId, form.customerName])

  const filteredTaxOptions = useMemo(() => {
    const normalized = taxSearch.trim().toLowerCase()
    if (!normalized) return taxOptions
    return taxOptions.filter((option) => option.toLowerCase().includes(normalized))
  }, [taxSearch])

  const filteredProducts = useMemo(() => {
    const normalized = productSearch.trim().toLowerCase()
    if (!normalized) return inventoryProducts
    return inventoryProducts.filter((product) =>
      [product.productName, product.description || '', product.hsnSac || '']
        .some((value) => value.toLowerCase().includes(normalized))
    )
  }, [inventoryProducts, productSearch])

  // Load quotation data
  useEffect(() => {
    const loadQuotation = async () => {
      if (!id) {
        setToast('Quotation ID not found')
        navigate('/sales/quotations')
        return
      }

      try {
        setIsLoading(true)
        const quotation = await fetchLeadById(id)
        if (!quotation) {
          setToast('Quotation not found')
          navigate('/sales/quotations')
          return
        }

        setReturnType(quotation.quotationType === 'sold' ? 'sold' : 'rent')

        // Populate form with quotation data
        const newForm = { ...initialForm }
        
        // Basic customer details
        newForm.customerName = quotation.companyName || ''
        newForm.customerId = quotation.customerId || ''
        newForm.customerName = quotation.companyName || ''
        newForm.contactPerson = quotation.contactPerson || ''
        newForm.email = quotation.email || ''
        newForm.mobile = quotation.mobile || ''
        
        // Quotation details
        const qDetails = quotation.quotationDetails || {}
        newForm.subject = qDetails.subject || ''
        newForm.serviceName = qDetails.serviceName || ''
        newForm.serviceCost = String(qDetails.serviceCost || '')
        newForm.serviceTax = normalizeQuotationTax(qDetails.serviceTax)
        newForm.freightName = qDetails.freightName || ''
        newForm.freightCost = String(qDetails.freightCost || '')
        newForm.freightTax = normalizeQuotationTax(qDetails.freightTax)
        newForm.dollarInRupee = String(qDetails.dollarInRupee || '')
        newForm.wht = String(qDetails.wht || '')
        newForm.partnerMargin = String(qDetails.partnerMargin || '')
        newForm.currency = qDetails.currency || ''
        newForm.validity = String(qDetails.validity || '')
        newForm.delivery = qDetails.delivery || ''
        newForm.payment = qDetails.payment || ''
        newForm.expectedClosure = qDetails.expectedClosure || ''
        newForm.note = qDetails.note || ''
        newForm.enterpriseQuot = qDetails.enterpriseQuot || 'No'
        newForm.addressRequired = qDetails.addressRequired || false
        newForm.signatureRequired = qDetails.signatureRequired || false

        const loadedProductRows = createProductRows(quotation.products || [])

        setForm(newForm)
        setProductRows(loadedProductRows)
        setIsLoading(false)
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to load quotation'
        setToast(errorMessage)
        console.error('Load error:', err)
        setIsLoading(false)
      }
    }

    void loadQuotation()
  }, [id, navigate])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (taxDropdownRef.current && !taxDropdownRef.current.contains(event.target as Node)) {
        setOpenTaxDropdownId(null)
      }
      const clickedInsideProductDropdown = [...productDropdownRefs.current.values()]
        .some((element) => element.contains(event.target as Node))
      if (!clickedInsideProductDropdown) {
        setOpenProductDropdownId(null)
        setProductSearch('')
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const validationErrors = useMemo(() => {
    const nextErrors: Record<string, string> = {}

    // VALIDATE ONLY FIELDS MARKED WITH "*" IN THE FORM

    // Customer Details (Row 1)
    if (!form.customerName.trim()) {
      nextErrors.customerName = 'Customer Name is required'
    }

    productRows.forEach((product) => {
      const errorKey = (field: string) => `${product.id}.${field}`
      if (!product.productName.trim()) nextErrors[errorKey('productName')] = 'Product is required'
      if (!product.productDescription.trim()) nextErrors[errorKey('productDescription')] = 'Description is required'
      if (!product.quantity.trim() || Number.isNaN(Number(product.quantity)) || Number(product.quantity) <= 0) {
        nextErrors[errorKey('quantity')] = 'Quantity must be a number greater than zero'
      }

      const hasExpectedVendorPrice = product.expectedVendorPrice.trim()
        && !Number.isNaN(Number(product.expectedVendorPrice))
        && Number(product.expectedVendorPrice) > 0
      const hasUnitPrice = product.unitPrice.trim()
        && !Number.isNaN(Number(product.unitPrice))
        && Number(product.unitPrice) > 0
      if (!hasExpectedVendorPrice && !hasUnitPrice) {
        nextErrors[errorKey('unitPrice')] = 'At least one price (Unit Price or Expected Vendor Price) is required'
      }
      if (!product.tax.trim() || product.tax === '--Select--') {
        nextErrors[errorKey('tax')] = 'Tax is required'
      }
    })

    // Commercial Section - Fields marked with "*"
    if (!form.currency.trim() || form.currency === '') {
      nextErrors.currency = 'Currency is required'
    }

    if (!form.validity.trim() || Number.isNaN(Number(form.validity)) || Number(form.validity) < 0) {
      nextErrors.validity = 'Validity (Days) is required'
    }

    if (!form.delivery.trim()) {
      nextErrors.delivery = 'Delivery is required'
    }

    if (!form.payment.trim() || form.payment === '') {
      nextErrors.payment = 'Payment is required'
    }

    return nextErrors
  }, [form, productRows])

  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, type, value, checked } = event.target as HTMLInputElement
    setForm((prev) => ({ 
      ...prev, 
      [name]: type === 'checkbox' ? checked : value 
    }))
  }

  const handleCustomerChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const customer = customers.find((item) => item._id === event.target.value)
    const contact = customer?.contacts?.[0]
    setForm((prev) => ({
      ...prev,
      customerId: customer?._id || '',
      customerName: customer?.companyName || customer?.customerName || '',
      contactPerson: contact?.name || '',
      email: contact?.email || customer?.email || '',
      mobile: contact?.phone || customer?.phone || '',
    }))
  }

  const updateProductField = <Field extends keyof Omit<QuotationProductDraft, 'id'>>(
    productId: string,
    field: Field,
    value: QuotationProductDraft[Field]
  ) => {
    setProductRows((previous) => previous.map((product) => (
      product.id === productId ? { ...product, [field]: value } : product
    )))
  }

  const handleInventoryProductSelect = (productId: string, inventoryProduct: InventoryProduct) => {
    const vendorPrice = Number(inventoryProduct.price)
    setProductRows((previous) => previous.map((product) => (
      product.id === productId
        ? {
            ...product,
            inventoryProductId: inventoryProduct.id || inventoryProduct._id || '',
            productName: inventoryProduct.productName,
            productDescription: inventoryProduct.description || '',
            hsnSac: inventoryProduct.hsnSac || '',
            expectedVendorPrice: Number.isFinite(vendorPrice) && vendorPrice > 0 ? String(vendorPrice) : '',
            tax: inventoryProduct.gst || '',
          }
        : product
    )))
    setOpenProductDropdownId(null)
    setProductSearch('')
  }

  const handleManualProductSelect = (productId: string, productName: string) => {
    const name = productName.trim()
    if (!name) return
    setProductRows((previous) => previous.map((product) => (
      product.id === productId
        ? {
            ...product,
            inventoryProductId: '',
            productName: name,
            productDescription: '',
            hsnSac: '',
            expectedVendorPrice: '',
            tax: '',
          }
        : product
    )))
    setOpenProductDropdownId(null)
    setProductSearch('')
  }

  const addProduct = (afterProductId: string) => {
    const newProduct = createEmptyProduct()
    setProductRows((previous) => {
      const productIndex = previous.findIndex((product) => product.id === afterProductId)
      const insertionIndex = productIndex < 0 ? previous.length : productIndex + 1
      return [
        ...previous.slice(0, insertionIndex),
        newProduct,
        ...previous.slice(insertionIndex),
      ]
    })
    return newProduct.id
  }

  const removeProduct = (productId: string) => {
    setProductRows((previous) => previous.length > 1
      ? previous.filter((product) => product.id !== productId)
      : previous)
  }

  const handleTaxSelect = (productId: string, option: string) => {
    updateProductField(productId, 'tax', option)
    setTaxSearch('')
    setOpenTaxDropdownId(null)
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const errors = validationErrors
    
    if (Object.keys(errors).length > 0) {
      setErrors(errors)
      return
    }

    setIsSubmitting(true)
    try {
      if (!id) {
        throw new Error('Quotation ID not found')
      }

      const products = groupQuotationProducts(productRows).flatMap((group, groupIndex) => group.map(({ id: _id, ...productData }) => ({
        ...productData,
        optionGroup: groupIndex === 0 ? 'primary' as const : 'alternative' as const,
      })))

      // Create quotation payload with all available data
      const payload = {
        companyName: form.customerName,
        customerId: form.customerId,
        contactPerson: form.contactPerson || 'Not provided',
        email: form.email || 'noemail@noemail.com',
        mobile: form.mobile || '0000000000',
        leadStatus: 'Proposal Sent',
        products,
        quotationDetails: {
          subject: form.subject || '',
          serviceName: form.serviceName || '',
          serviceCost: form.serviceCost || '',
          serviceTax: form.serviceTax || '',
          freightName: form.freightName || '',
          freightCost: form.freightCost || '',
          freightTax: form.freightTax || '',
          dollarInRupee: form.dollarInRupee || '',
          wht: form.wht || '',
          partnerMargin: form.partnerMargin || '',
          currency: form.currency || '',
          validity: form.validity || '',
          delivery: form.delivery || '',
          payment: form.payment || '',
          expectedClosure: form.expectedClosure || '',
          note: form.note || '',
          enterpriseQuot: form.enterpriseQuot || 'No',
          addressRequired: form.addressRequired,
          signatureRequired: form.signatureRequired,
        },
      }

      // Call API to update quotation
      const updatedQuotation = await updateLead(id, payload)
      setErrors({})
      
      // Clear API cache to ensure fresh data loads
      clearApiCache()

      const updatedId = updatedQuotation?.data?._id || id
      setSuccessDestination(`/sales/quotations/view/${updatedId}`)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to update quotation'
      setToast(errorMessage)
      console.error('Submit error:', err)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleReset = () => {
    setForm({ ...initialForm, subject: form.subject })
    setProductRows(createProductRows())
    setErrors({})
    setToast(null)
    setOpenTaxDropdownId(null)
    setOpenProductDropdownId(null)
    setProductSearch('')
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="crm-page-heading">Loading Quotation...</h1>
        </div>
        <div className="rounded-lg border border-[#EFECE5] bg-white p-6 shadow-sm">
          <p className="text-gray-500">Please wait...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
          <button
    type="button"
    onClick={() => navigate(`/sales/quotations/${returnType}`)}
    className="mb-3 flex items-center gap-1 text-sm text-[#111827] hover:underline cursor-pointer"
  >
    ← Back to {returnType === 'sold' ? 'Sold' : 'Rent'} Quotations
  </button>
        <h1 className="crm-page-heading">Edit Quotation</h1>
      </div>

      <form onSubmit={handleSubmit} className="rounded-lg border border-[#EFECE5] bg-white p-6 shadow-sm">
        <div className="space-y-0">
          {/* Customer Details */}
          <div className="grid gap-4 md:grid-cols-2 pb-4 mb-4 border-b border-[#D1D5DB]">
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Customer Name <span className="required-asterisk">*</span></span>
              <select
                name="customerId"
                value={form.customerId}
                onChange={handleCustomerChange}
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${errors.customerName ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`}
              >
                <option value="">Select Customer</option>
                {customers.map((customer) => <option key={customer._id} value={customer._id}>{customer.companyName || customer.customerName}</option>)}
              </select>
              <FieldError message={errors.customerName} />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Contact Person</span>
              <input
                name="contactPerson"
                value={form.contactPerson}
                readOnly
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="Contact person name"
              />
            </label>

          </div>

          <section aria-label="Quotation products" className="pb-2">
            <QuotationProductsEditor
              products={productRows}
              errors={errors}
              inventoryProducts={inventoryProducts}
              isLoadingProducts={isLoadingProducts}
              productLoadError={productLoadError}
              allowManualProducts={returnType === 'rent'}
              showSbuUom
              onChange={updateProductField}
              onSelectInventoryProduct={handleInventoryProductSelect}
              onSelectManualProduct={handleManualProductSelect}
              onAddProduct={addProduct}
              onRemoveProduct={removeProduct}
            />
          </section>

          {/* Commercial Section Row 1 */}
          <div className="grid gap-4 md:grid-cols-3 pb-4 mb-4">
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Service Name</span>
              <input
                name="serviceName"
                value={form.serviceName}
                onChange={handleChange}
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="Service name"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Service Cost</span>
              <input
                name="serviceCost"
                value={form.serviceCost}
                onChange={handleChange}
                type="number"
                min="0"
                step="0.01"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="0.00"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Service Tax (%)</span>
              <select
                name="serviceTax"
                value={form.serviceTax}
                onChange={handleChange}
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              >
                <option value="">--Select--</option>
                {taxOptions.slice(1).map((option) => <option key={option} value={option}>{option}</option>)}
                {form.serviceTax && !taxOptions.includes(form.serviceTax)
                  ? <option value={form.serviceTax}>{form.serviceTax}</option>
                  : null}
              </select>
            </label>
          </div>

          {/* Commercial Section Row 2 */}
          <div className="grid gap-4 md:grid-cols-3 pb-4 mb-4">
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Freight Name</span>
              <input
                name="freightName"
                value={form.freightName}
                onChange={handleChange}
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="Freight name"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Freight Cost</span>
              <input
                name="freightCost"
                value={form.freightCost}
                onChange={handleChange}
                type="number"
                min="0"
                step="0.01"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="0.00"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Freight Tax (%)</span>
              <select
                name="freightTax"
                value={form.freightTax}
                onChange={handleChange}
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              >
                <option value="">--Select--</option>
                {taxOptions.slice(1).map((option) => <option key={option} value={option}>{option}</option>)}
                {form.freightTax && !taxOptions.includes(form.freightTax)
                  ? <option value={form.freightTax}>{form.freightTax}</option>
                  : null}
              </select>
            </label>
          </div>

          {/* Commercial Section Row 3 */}
          <div className="grid gap-4 md:grid-cols-3 pb-4 mb-4">
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">1 Dollar In Rupee</span>
              <input
                name="dollarInRupee"
                value={form.dollarInRupee}
                onChange={handleChange}
                type="number"
                min="0"
                step="0.01"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="0.00"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">WHT (%)</span>
              <input
                name="wht"
                value={form.wht}
                onChange={handleChange}
                type="number"
                min="0"
                step="0.01"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="0"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Partner Margin (%)</span>
              <input
                name="partnerMargin"
                value={form.partnerMargin}
                onChange={handleChange}
                type="number"
                min="0"
                step="0.01"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="0"
              />
            </label>
          </div>

          {/* Commercial Section Row 4 */}
          <div className="grid gap-4 md:grid-cols-4 pb-4 mb-4">
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Currency <span className="required-asterisk">*</span></span>

<select
  name="currency"
  value={form.currency}
  onChange={handleChange}
  className={`cursor-pointer w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
    errors.currency
      ? 'border-red-500 ring-red-100 focus:ring-red-200'
      : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'
  }`}
>
  <option value="">--Select--</option>
  <option value="Rupee ₹">Rupee ₹</option>
  <option value="Dollar $">Dollar $</option>
  <option value="Euro €">Euro €</option>
  <option value="Pound £">Pound £</option>
</select>
              <FieldError message={errors.currency} />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Validity (Days) <span className="required-asterisk">*</span></span>
              <input
                name="validity"
                value={form.validity}
                onChange={handleChange}
                type="number"
                min="0"
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${errors.validity ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`}
                placeholder="0"
              />
              <FieldError message={errors.validity} />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Delivery <span className="required-asterisk">*</span></span>
              <input
                name="delivery"
                value={form.delivery}
                onChange={handleChange}
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${errors.delivery ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`}
                placeholder="Delivery"
              />
              <FieldError message={errors.delivery} />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Payment <span className="required-asterisk">*</span></span>
              <select
  name="payment"
  value={form.payment}
  onChange={handleChange}
  className={`cursor-pointer w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
    errors.payment
      ? 'border-red-500 ring-red-100 focus:ring-red-200'
      : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'
  }`}
>
  <option value="">--Select--</option>
  <option value="As per MSA">As per MSA</option>
  <option value="100% Advance">100% Advance</option>
  <option value="50% Advance and 50% After Delivery">
    50% Advance and 50% After Delivery
  </option>
  <option value="30 Days">30 Days</option>
  <option value="45 Days">45 Days</option>
  <option value="60 Days">60 Days</option>
  <option value="90 Days">90 Days</option>
  <option value="Custom">Custom</option>
</select>
              <FieldError message={errors.payment} />
            </label>
          </div>

          {/* Commercial Section Row 5 */}
          <div className="grid gap-4 md:grid-cols-4 pb-4 mb-4 border-b border-[#D1D5DB]">
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Expected Closure</span>
              <input
                name="expectedClosure"
                value={form.expectedClosure}
                onChange={handleChange}
                type="date"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Note</span>
              <input
                name="note"
                value={form.note}
                onChange={handleChange}
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="Additional notes"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Enterprise Quot</span>
              <select
                name="enterpriseQuot"
                value={form.enterpriseQuot}
                onChange={handleChange}
                className="cursor-pointer w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              >
                <option value="No">No</option>
                <option value="Yes">Yes</option>
              </select>
            </label>
          </div>

          {/* Checkboxes Row */}
          <div className="flex flex-col gap-3 pb-4 mb-4 border-b border-[#D1D5DB]">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                name="addressRequired"
                checked={form.addressRequired}
                onChange={handleChange}
                className="cursor-pointer h-4 w-4 rounded border-[#E5E7EB]"
              />
              <span className="text-sm text-gray-700">Address Required in Quotation</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                name="signatureRequired"
                checked={form.signatureRequired}
                onChange={handleChange}
                className="cursor-pointer h-4 w-4 rounded border-[#E5E7EB]"
              />
              <span className="text-sm text-gray-700">Signature Required</span>
            </label>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-[#111827] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1E293B] disabled:bg-gray-400 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Updating...' : 'Update'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={isSubmitting}
              className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-[#EFECE5] bg-[#F2EFE8] px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-[#E7E3DA] disabled:bg-gray-200 disabled:cursor-not-allowed"
            >
              <RefreshCcw className="h-4 w-4" /> Reset
            </button>
          </div>
        </div>
      </form>

      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
      {successDestination && (
        <CenterToast
          message="Quotation updated successfully"
          onClose={() => {
            const destination = successDestination
            setSuccessDestination(null)
            navigate(destination)
          }}
        />
      )}
    </div>
  )
}
