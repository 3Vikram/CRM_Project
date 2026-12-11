'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Minus, Plus, RefreshCcw } from 'lucide-react'
import { Toast } from '@/sales/components/toast'
import { fetchLeadById, updateLead, type LeadRecord } from '@/sales/lib/leadApi'
import { fetchCustomers, type CustomerApiRecord } from '@/sales/lib/customerApi'
import { clearApiCache } from '@/sales/lib/apiCache'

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

type ProductOptionGroup = 'primary' | 'alternative'

type LineItemDocument = {
  fileName?: string
  filePath?: string
}

type QuotationProductDraft = {
  id: string
  productName: string
  sbu: string
  productDescription: string
  hsnSac: string
  uom: string
  quantity: string
  expectedVendorPrice: string
  unitPrice: string
  tax: string
  optionGroup: ProductOptionGroup
  lineItems?: LineItemDocument | string
  lineItemsFile: File | null
}

const createEmptyProduct = (optionGroup: ProductOptionGroup = 'primary'): QuotationProductDraft => ({
  id: `product-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  productName: '',
  sbu: '',
  productDescription: '',
  hsnSac: '',
  uom: '',
  quantity: '',
  expectedVendorPrice: '',
  unitPrice: '',
  tax: '',
  optionGroup,
  lineItemsFile: null,
})

const createProductRows = (products: NonNullable<LeadRecord['products']> = []) => {
  const hasOptionGroups = products.some((product) => product.optionGroup === 'primary' || product.optionGroup === 'alternative')
  const rows = products.map((product, index) => {
    const optionGroup = product.optionGroup || (hasOptionGroups ? 'primary' : index === 0 ? 'primary' : 'alternative')
    return {
      id: `saved-product-${index}-${Math.random().toString(36).slice(2, 8)}`,
      productName: product.productName || '',
      sbu: product.sbu || '',
      productDescription: product.productDescription || '',
      hsnSac: product.hsnSac || '',
      uom: product.uom || '',
      quantity: product.quantity === undefined || product.quantity === null ? '' : String(product.quantity),
      expectedVendorPrice: product.expectedVendorPrice === undefined || product.expectedVendorPrice === null ? '' : String(product.expectedVendorPrice),
      unitPrice: product.unitPrice === undefined || product.unitPrice === null ? '' : String(product.unitPrice),
      tax: product.tax || '',
      optionGroup,
      lineItems: product.lineItems,
      lineItemsFile: null,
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
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [returnType, setReturnType] = useState<'rent' | 'sold'>('rent')
  const [customers, setCustomers] = useState<CustomerApiRecord[]>([])
  const [productRows, setProductRows] = useState<QuotationProductDraft[]>(() => createProductRows())
  const [openTaxDropdownId, setOpenTaxDropdownId] = useState<string | null>(null)
  const [taxSearch, setTaxSearch] = useState('')
  const taxDropdownRef = useRef<HTMLDivElement | null>(null)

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
        newForm.serviceTax = String(qDetails.serviceTax || '')
        newForm.freightName = qDetails.freightName || ''
        newForm.freightCost = String(qDetails.freightCost || '')
        newForm.freightTax = String(qDetails.freightTax || '')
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

  const handleOptionChange = (productId: string, value: string) => {
    updateProductField(productId, 'optionGroup', value === 'Yes' ? 'alternative' : 'primary')
  }

  const addProduct = (afterProductId: string) => {
    setProductRows((previous) => {
      const productIndex = previous.findIndex((product) => product.id === afterProductId)
      const insertionIndex = productIndex < 0 ? previous.length : productIndex + 1
      return [
        ...previous.slice(0, insertionIndex),
        createEmptyProduct(),
        ...previous.slice(insertionIndex),
      ]
    })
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

  const renderProductRows = () => productRows.map((product, index) => {
    const productError = (field: string) => errors[`${product.id}.${field}`]
    const lineItemsFileName = typeof product.lineItems === 'string'
      ? product.lineItems.split('/').pop() || product.lineItems
      : product.lineItems?.fileName || product.lineItems?.filePath?.split('/').pop()
    return (
      <div key={product.id} data-product-row={product.id} className="mb-3 rounded-lg border border-[#E5E7EB] p-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.15fr_0.7fr_1.35fr_0.9fr_0.65fr_0.7fr]">
          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">Product <span className="required-asterisk">*</span></span>
            <input
              value={product.productName}
              onChange={(event) => updateProductField(product.id, 'productName', event.target.value)}
              className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${productError('productName') ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`}
              placeholder="Product name"
            />
            {productError('productName') && <p className="text-xs text-red-600">{productError('productName')}</p>}
          </label>

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">SBU</span>
            <input
              value={product.sbu}
              onChange={(event) => updateProductField(product.id, 'sbu', event.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              placeholder="SBU"
            />
          </label>

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">Description <span className="required-asterisk">*</span></span>
            <input
              value={product.productDescription}
              onChange={(event) => updateProductField(product.id, 'productDescription', event.target.value)}
              className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${productError('productDescription') ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`}
              placeholder="Product description"
            />
            {productError('productDescription') && <p className="text-xs text-red-600">{productError('productDescription')}</p>}
          </label>

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">HSN/SAC</span>
            <input
              value={product.hsnSac}
              onChange={(event) => updateProductField(product.id, 'hsnSac', event.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              placeholder="HSN or SAC code"
            />
          </label>

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">UOM</span>
            <input
              value={product.uom}
              onChange={(event) => updateProductField(product.id, 'uom', event.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              placeholder="UOM"
            />
          </label>

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">Quantity <span className="required-asterisk">*</span></span>
            <input
              value={product.quantity}
              onChange={(event) => updateProductField(product.id, 'quantity', event.target.value)}
              type="number"
              min="0"
              className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${productError('quantity') ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`}
              placeholder="0"
            />
            {productError('quantity') && <p className="text-xs text-red-600">{productError('quantity')}</p>}
          </label>
        </div>

        <div className="mt-3 grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_1fr_1fr_1.25fr_0.9fr_auto_auto]">
          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">Expected Vendor Price <span className="required-asterisk">*</span></span>
            <input
              value={product.expectedVendorPrice}
              onChange={(event) => updateProductField(product.id, 'expectedVendorPrice', event.target.value)}
              type="number"
              min="0"
              step="0.01"
              className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${productError('unitPrice') ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`}
              placeholder="0.00"
            />
          </label>

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">Unit Price <span className="required-asterisk">*</span></span>
            <input
              value={product.unitPrice}
              onChange={(event) => updateProductField(product.id, 'unitPrice', event.target.value)}
              type="number"
              min="0"
              step="0.01"
              className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${productError('unitPrice') ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`}
              placeholder="0.00"
            />
            {productError('unitPrice') && <p className="text-xs text-red-600">{productError('unitPrice')}</p>}
          </label>

          <div
            ref={openTaxDropdownId === product.id ? taxDropdownRef : null}
            className="relative space-y-1"
          >
            <span className="text-xs font-semibold uppercase text-gray-500">Tax <span className="required-asterisk">*</span></span>
            <input
              readOnly
              value={product.tax}
              onClick={() => setOpenTaxDropdownId(product.id)}
              onFocus={() => setOpenTaxDropdownId(product.id)}
              onMouseDown={(event) => event.preventDefault()}
              placeholder="--Select--"
              className={`cursor-pointer w-full rounded-lg border px-3 py-2 pr-10 text-sm focus:outline-none focus:ring-2 ${productError('tax') ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`}
              aria-label={`Tax for product ${index + 1}`}
            />
            <span className="pointer-events-none absolute right-3 top-[38px] text-gray-400">▼</span>
            {openTaxDropdownId === product.id && (
              <div className="absolute z-20 mt-1 w-full rounded-lg border border-[#E5E7EB] bg-white shadow-lg">
                <div className="border-b border-[#EFECE5] p-2">
                  <input
                    autoFocus
                    value={taxSearch}
                    onChange={(event) => setTaxSearch(event.target.value)}
                    placeholder="Search tax"
                    className="w-full rounded-md border border-[#E5E7EB] px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                    aria-label={`Search tax for product ${index + 1}`}
                  />
                </div>
                <div className="max-h-52 overflow-y-auto">
                  {filteredTaxOptions.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => handleTaxSelect(product.id, option)}
                      className={`block w-full px-3 py-2 text-left text-sm hover:bg-[#F2EFE8] ${product.tax === option ? 'bg-[#F2EFE8] font-medium text-gray-900' : 'text-gray-700'}`}
                    >
                      {option}
                    </button>
                  ))}
                  {filteredTaxOptions.length === 0 && (
                    <div className="px-3 py-2 text-sm text-gray-500">No tax option found.</div>
                  )}
                </div>
              </div>
            )}
            {productError('tax') && <p className="text-xs text-red-600">{productError('tax')}</p>}
          </div>

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">Add LineItems</span>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
              onChange={(event) => updateProductField(product.id, 'lineItemsFile', event.target.files?.[0] || null)}
              className="w-full rounded-lg border border-[#E5E7EB] px-2 py-[7px] text-xs file:mr-2 file:rounded file:border-0 file:bg-slate-100 file:px-2 file:py-1 file:text-xs"
              aria-label={`Add LineItems for product ${index + 1}`}
            />
            {(product.lineItemsFile?.name || lineItemsFileName) && (
              <span className="block truncate text-[11px] text-gray-500" title={product.lineItemsFile?.name || lineItemsFileName}>
                {product.lineItemsFile?.name || lineItemsFileName}
              </span>
            )}
          </label>

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">OR Option</span>
            <select
              value={product.optionGroup === 'alternative' ? 'Yes' : 'No'}
              onChange={(event) => handleOptionChange(product.id, event.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              aria-label={`OR Option for product ${index + 1}`}
            >
              <option value="No">No</option>
              <option value="Yes">Yes</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => addProduct(product.id)}
            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-md bg-[#0F9F8A] text-white hover:bg-[#0D8A78]"
            aria-label={`Add product after item ${index + 1}`}
            title="Add product"
          >
            <Plus className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => removeProduct(product.id)}
            disabled={productRows.length <= 1}
            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-md bg-[#E36B6B] text-white hover:bg-[#CE5E5E] disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={`Remove product ${index + 1}`}
            title="Remove product"
          >
            <Minus className="h-5 w-5" />
          </button>
        </div>
      </div>
    )
  })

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

      const uploadedLineItems: File[] = []
      const products = productRows.map((product) => {
        const { id: _id, lineItemsFile, ...productData } = product
        if (!lineItemsFile) return productData
        const lineItemsUploadIndex = uploadedLineItems.push(lineItemsFile) - 1
        return { ...productData, lineItemsUploadIndex }
      })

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
      let updatePayload: Partial<LeadRecord> | FormData = payload
      if (uploadedLineItems.length > 0) {
        const formData = new FormData()
        formData.append('products', JSON.stringify(products))
        formData.append('quotationDetails', JSON.stringify(payload.quotationDetails))
        Object.entries(payload).forEach(([key, value]) => {
          if (key !== 'products' && key !== 'quotationDetails') formData.append(key, String(value))
        })
        uploadedLineItems.forEach((file) => formData.append('quotationLineItems', file))
        updatePayload = formData
      }

      const updatedQuotation = await updateLead(id, updatePayload)
      setErrors({})
      
      // Clear API cache to ensure fresh data loads
      clearApiCache()

      const updatedId = updatedQuotation?.data?._id || id
      navigate(`/sales/quotations/view/${updatedId}`)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to update quotation'
      setToast(errorMessage)
      console.error('Submit error:', err)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleReset = () => {
    setForm(initialForm)
    setProductRows(createProductRows())
    setErrors({})
    setToast(null)
    setOpenTaxDropdownId(null)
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
          <div className="grid gap-4 md:grid-cols-3 pb-4 mb-4 border-b border-[#D1D5DB]">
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
              {errors.customerName && <p className="text-xs text-red-600">{errors.customerName}</p>}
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

            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Subject</span>
              <input
                name="subject"
                value={form.subject}
                onChange={handleChange}
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="Quotation subject"
              />
            </label>
          </div>

          <section aria-label="Quotation products" className="pb-2">
            <div className="mb-3">
              <h2 className="text-sm font-bold uppercase text-gray-700">Products</h2>
            </div>
            {renderProductRows()}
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
              <input
                name="serviceTax"
                value={form.serviceTax}
                onChange={handleChange}
                type="number"
                min="0"
                step="0.01"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="0"
              />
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
              <input
                name="freightTax"
                value={form.freightTax}
                onChange={handleChange}
                type="number"
                min="0"
                step="0.01"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="0"
              />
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
              {errors.currency && <p className="text-xs text-red-600">{errors.currency}</p>}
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
              {errors.validity && <p className="text-xs text-red-600">{errors.validity}</p>}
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
              {errors.delivery && <p className="text-xs text-red-600">{errors.delivery}</p>}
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
              {errors.payment && <p className="text-xs text-red-600">{errors.payment}</p>}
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
    </div>
  )
}
