'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { RefreshCcw } from 'lucide-react'
import { Toast } from '@/sales/components/toast'
import { createLead } from '@/sales/lib/leadApi'
import { fetchCustomers, type CustomerApiRecord } from '@/sales/lib/customerApi'
import { clearApiCache } from '@/sales/lib/apiCache'
import { getAuthHeaders } from '@/sales/lib/apiAuth'
import { groupQuotationProducts } from '@/sales/lib/quotationProductGroups'
import { FieldError } from '@/sales/components/FieldError'
import QuotationProductsEditor, {
  createEmptyQuotationProduct,
  type EditableQuotationProductField,
  type InventoryProductOption,
  type QuotationProductDraft,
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

const initialForm = {
  customerId: '',
  customerName: '',
  contactPerson: '',
  email: '',
  mobile: '',
  productName: '',
  productDescription: '',
  hsnSac: '',
  quantity: '',
  expectedVendorPrice: '',
  unitPrice: '',
  tax: '',
  orOption: 'No',
  product2Name: '',
  product2Description: '',
  product2HsnSac: '',
  product2Quantity: '',
  product2ExpectedVendorPrice: '',
  product2UnitPrice: '',
  product2Tax: '',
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

export default function QuotationFormPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const conversionCustomer = (location.state as { customer?: { _id?: string; id?: string; companyName?: string; customerName?: string; contactPerson?: string; email?: string; mobile?: string; phone?: string; contacts?: CustomerApiRecord['contacts'] } } | null)?.customer
  const { type } = useParams<{ type?: string }>()
  const quotationType: 'rent' | 'sold' = type === 'sold' ? 'sold' : 'rent'
  const isRentQuotation = quotationType === 'rent'
  const [form, setForm] = useState(initialForm)
  const [productRows, setProductRows] = useState<QuotationProductDraft[]>(() => [createEmptyQuotationProduct()])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [toast, setToast] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [customers, setCustomers] = useState<CustomerApiRecord[]>([])
  const [inventoryProducts, setInventoryProducts] = useState<InventoryProduct[]>([])
  const [isLoadingProducts, setIsLoadingProducts] = useState(false)
  const [productLoadError, setProductLoadError] = useState('')
  const [productSearch, setProductSearch] = useState('')
  const [product2Search, setProduct2Search] = useState('')
  const [productDropdownOpen, setProductDropdownOpen] = useState(false)
  const [product2DropdownOpen, setProduct2DropdownOpen] = useState(false)
  const [selectedProductId, setSelectedProductId] = useState('')
  const [selectedProduct2Id, setSelectedProduct2Id] = useState('')
  const [isProductManual, setIsProductManual] = useState(false)
  const [isProduct2Manual, setIsProduct2Manual] = useState(false)
  const [taxDropdownOpen, setTaxDropdownOpen] = useState(false)
  const [taxSearch, setTaxSearch] = useState('')
  const [tax2DropdownOpen, setTax2DropdownOpen] = useState(false)
  const [tax2Search, setTax2Search] = useState('')
  const taxDropdownRef = useRef<HTMLDivElement | null>(null)
  const tax2DropdownRef = useRef<HTMLDivElement | null>(null)
  const productDropdownRef = useRef<HTMLDivElement | null>(null)
  const product2DropdownRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const loadCustomers = async () => {
      try {
        const response = await fetchCustomers({ limit: 100, fresh: true })
        setCustomers((current) => {
          const records = response.data || []
          if (!conversionCustomer) return records
          const selectedId = conversionCustomer._id || conversionCustomer.id || ''
          if (!selectedId || records.some((customer) => customer._id === selectedId)) return records
          return [{
            _id: selectedId,
            companyName: conversionCustomer.companyName || conversionCustomer.customerName || '',
            customerName: conversionCustomer.companyName || conversionCustomer.customerName || '',
            email: conversionCustomer.email || '',
            phone: conversionCustomer.mobile || conversionCustomer.phone || '',
            contacts: conversionCustomer.contacts || [],
          }, ...records]
        })
      } catch (error) {
        console.error('Unable to load quotation customers:', error)
        setToast('Unable to load customers')
      }
    }
    void loadCustomers()
  }, [conversionCustomer])

  useEffect(() => {
    if (!conversionCustomer) return
    const id = conversionCustomer._id || conversionCustomer.id || ''
    const companyName = conversionCustomer.companyName || conversionCustomer.customerName || ''
    const contact = conversionCustomer.contacts?.[0]
    setCustomers((current) => current.some((customer) => customer._id === id)
      ? current
      : [{ _id: id, companyName, customerName: companyName, email: conversionCustomer.email || '', phone: conversionCustomer.mobile || conversionCustomer.phone || '', contacts: conversionCustomer.contacts || [] }, ...current])
    setForm((current) => ({
      ...current,
      customerId: id,
      customerName: companyName,
      contactPerson: contact?.name || conversionCustomer.contactPerson || '',
      email: contact?.email || conversionCustomer.email || '',
      mobile: contact?.phone || conversionCustomer.mobile || conversionCustomer.phone || '',
    }))
  }, [conversionCustomer])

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
        if (!Array.isArray(result)) {
          throw new Error('Inventory returned an invalid product list.')
        }
        setInventoryProducts((result as InventoryProduct[]).filter((product) => product.isActive !== false && product.productName))
      } catch (error) {
        setProductLoadError(error instanceof Error ? error.message : 'Unable to fetch Inventory products.')
        setInventoryProducts([])
      } finally {
        setIsLoadingProducts(false)
      }
    }
    void loadInventoryProducts()
  }, [])

  const getTaxRate = (taxValue: string) => {
    const match = taxValue.match(/(\d+(?:\.\d+)?)/)
    return match ? Number(match[1]) : Number.NaN
  }

  const filteredTaxOptions = useMemo(() => {
    const normalized = taxSearch.trim().toLowerCase()
    if (!normalized) return taxOptions
    return taxOptions.filter((option) => option.toLowerCase().includes(normalized))
  }, [taxSearch])

  const filteredTax2Options = useMemo(() => {
    const normalized = tax2Search.trim().toLowerCase()
    if (!normalized) return taxOptions
    return taxOptions.filter((option) => option.toLowerCase().includes(normalized))
  }, [tax2Search])

  const filteredProducts = useMemo(() => {
    const normalized = productSearch.trim().toLowerCase()
    if (!normalized) return inventoryProducts
    return inventoryProducts.filter((product) =>
      [product.productName, product.description || '', product.hsnSac || '']
        .some((value) => value.toLowerCase().includes(normalized))
    )
  }, [inventoryProducts, productSearch])

  const filteredProducts2 = useMemo(() => {
    const normalized = product2Search.trim().toLowerCase()
    if (!normalized) return inventoryProducts
    return inventoryProducts.filter((product) =>
      [product.productName, product.description || '', product.hsnSac || '']
        .some((value) => value.toLowerCase().includes(normalized))
    )
  }, [inventoryProducts, product2Search])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (taxDropdownRef.current && !taxDropdownRef.current.contains(event.target as Node)) {
        setTaxDropdownOpen(false)
      }
      if (tax2DropdownRef.current && !tax2DropdownRef.current.contains(event.target as Node)) {
        setTax2DropdownOpen(false)
      }
      if (productDropdownRef.current && !productDropdownRef.current.contains(event.target as Node)) {
        setProductDropdownOpen(false)
        setProductSearch('')
      }
      if (product2DropdownRef.current && !product2DropdownRef.current.contains(event.target as Node)) {
        setProduct2DropdownOpen(false)
        setProduct2Search('')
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
      const key = (field: string) => `${product.id}.${field}`
      if (!product.productName.trim()) nextErrors[key('productName')] = 'Product is required'
      if (!product.productDescription.trim()) nextErrors[key('productDescription')] = 'Description is required'
      if (!product.quantity.trim() || Number.isNaN(Number(product.quantity)) || Number(product.quantity) <= 0) {
        nextErrors[key('quantity')] = 'Quantity must be a number greater than zero'
      }

      const hasExpectedVendorPrice = product.expectedVendorPrice.trim()
        && !Number.isNaN(Number(product.expectedVendorPrice))
        && Number(product.expectedVendorPrice) > 0
      const hasUnitPrice = product.unitPrice.trim()
        && !Number.isNaN(Number(product.unitPrice))
        && Number(product.unitPrice) > 0
      if (!hasExpectedVendorPrice && !hasUnitPrice) {
        nextErrors[key('unitPrice')] = 'At least one price (Unit Price or Expected Vendor Price) is required'
      }
      if (isRentQuotation && product.isManual && !hasUnitPrice) {
        nextErrors[key('unitPrice')] = 'Unit Price is required for a manually entered product'
      }
      if (!product.tax.trim() || product.tax === '--Select--') {
        nextErrors[key('tax')] = 'Tax is required'
      }
    })

    // Commercial Section - Fields marked with "*"
    if (!form.expectedClosure.trim()) {
      nextErrors.expectedClosure = 'Please select the Expected Closure date.'
    }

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
  }, [form, isRentQuotation, productRows])

  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, type, value, checked } = event.target as HTMLInputElement
    setForm((prev) => ({ 
      ...prev, 
      [name]: type === 'checkbox' ? checked : value 
    }))
    if (name === 'expectedClosure') {
      setErrors((prev) => ({ ...prev, expectedClosure: '' }))
    }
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

  const updateProductField = (productId: string, field: EditableQuotationProductField, value: string) => {
    setProductRows((previous) => previous.map((product) => (
      product.id === productId ? { ...product, [field]: value } : product
    )))
  }

  const handleInventoryProductRowSelect = (productId: string, product: InventoryProductOption) => {
    const vendorPrice = Number(product.price)
    setProductRows((previous) => previous.map((row) => row.id === productId ? {
      ...row,
      inventoryProductId: product.id || product._id || '',
      productName: product.productName,
      productDescription: product.description || '',
      hsnSac: product.hsnSac || '',
      expectedVendorPrice: Number.isFinite(vendorPrice) && vendorPrice > 0 ? String(vendorPrice) : '',
      tax: product.gst || '',
      isManual: false,
    } : row))
  }

  const handleManualProductRowSelect = (productId: string, name: string) => {
    setProductRows((previous) => previous.map((row) => row.id === productId ? {
      ...row,
      inventoryProductId: '',
      productName: name,
      productDescription: '',
      hsnSac: '',
      expectedVendorPrice: '',
      tax: '',
      isManual: true,
    } : row))
  }

  const addProduct = (afterProductId: string) => {
    const newProduct = createEmptyQuotationProduct()
    setProductRows((previous) => {
      const index = previous.findIndex((product) => product.id === afterProductId)
      const insertAt = index < 0 ? previous.length : index + 1
      return [...previous.slice(0, insertAt), newProduct, ...previous.slice(insertAt)]
    })
    return newProduct.id
  }

  const removeProduct = (productId: string) => {
    setProductRows((previous) => previous.length > 1
      ? previous.filter((product) => product.id !== productId)
      : previous)
  }

  const handleProductSelect = (product: InventoryProduct, productNumber: 1 | 2) => {
    const selectedId = product.id || product._id || product.productName
    const vendorPrice = Number(product.price)
    const productValues = {
      productName: product.productName,
      productDescription: product.description || '',
      hsnSac: product.hsnSac || '',
      expectedVendorPrice: Number.isFinite(vendorPrice) && vendorPrice > 0 ? String(vendorPrice) : '',
      tax: product.gst || '',
    }

    if (productNumber === 1) {
      setIsProductManual(false)
      setSelectedProductId(selectedId)
      setProductSearch('')
      setProductDropdownOpen(false)
      setForm((prev) => ({ ...prev, ...productValues }))
    } else {
      setIsProduct2Manual(false)
      setSelectedProduct2Id(selectedId)
      setProduct2Search('')
      setProduct2DropdownOpen(false)
      setForm((prev) => ({
        ...prev,
        product2Name: productValues.productName,
        product2Description: productValues.productDescription,
        product2HsnSac: productValues.hsnSac,
        product2ExpectedVendorPrice: productValues.expectedVendorPrice,
        product2Tax: productValues.tax,
      }))
    }
  }

  const handleTaxSelect = (option: string) => {
    setForm((prev) => ({ ...prev, tax: option }))
    setTaxSearch('')
    setTaxDropdownOpen(false)
  }

  const handleTax2Select = (option: string) => {
    setForm((prev) => ({ ...prev, product2Tax: option }))
    setTax2Search('')
    setTax2DropdownOpen(false)
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const errors = validationErrors
    
    if (Object.keys(errors).length > 0) {
      // Only show validation errors for mandatory fields
      setErrors(errors)
      return
    }

    setIsSubmitting(true)
    try {
      const products = groupQuotationProducts(productRows).flatMap((group, groupIndex) => group.map((product) => ({
        ...(product.inventoryProductId ? { inventoryProductId: product.inventoryProductId } : {}),
        productName: product.productName,
        productDescription: product.productDescription || '',
        hsnSac: product.hsnSac || '',
        quantity: product.quantity,
        expectedVendorPrice: product.expectedVendorPrice || '',
        unitPrice: product.unitPrice || '',
        tax: product.tax || '',
        optionGroup: groupIndex === 0 ? 'primary' as const : 'alternative' as const,
        orOption: product.orOption,
      })))

      // Create quotation payload with all available data
      // Email and mobile can be empty/missing - backend will handle them
      const payload = {
        companyName: form.customerName,
        customerId: form.customerId,
        contactPerson: form.contactPerson || 'Not provided',
        email: form.email || 'noemail@noemail.com', // Provide default for required field
        mobile: form.mobile || '0000000000', // Provide default for required field
        quotationType,
        leadStatus: 'Proposal Sent',
        products,
        quotationDetails: {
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

      // Call API to create quotation
      await createLead(payload)
      setErrors({})
      setToast('Quotation saved successfully')
      
      // Clear API cache to ensure fresh data loads on dashboard
      clearApiCache()

      // Navigate to dashboard after a short delay
      setTimeout(() => {
        navigate(`/sales/quotations/${quotationType}`)
      }, 1500)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to save quotation'
      setToast(errorMessage)
      console.error('Submit error:', err)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleReset = () => {
    setForm(initialForm)
    setProductRows([createEmptyQuotationProduct()])
    setErrors({})
    setToast(null)
    setSelectedProductId('')
    setSelectedProduct2Id('')
    setIsProductManual(false)
    setIsProduct2Manual(false)
    setProductSearch('')
    setProduct2Search('')
  }

  return (
    <div className="space-y-6">
      <div>
          <button
    type="button"
    onClick={() => navigate(`/sales/quotations/${quotationType}`)}
    className="mb-3 flex items-center gap-1 text-sm text-[#111827] hover:underline cursor-pointer"
  >
    ← Back to {quotationType === 'sold' ? 'Sold' : 'Rent'} Quotations
  </button>
        <h1 className="crm-page-heading">Generate New {quotationType === 'sold' ? 'Sold' : 'Rent'} Quotation</h1>
      </div>

      <form onSubmit={handleSubmit} className="rounded-lg border border-[#EFECE5] bg-white p-6 shadow-sm">
        <div className="space-y-0">
          {/* Customer Details Row 1 */}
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

            
          {/* </div> */}

          {/* Customer Details Row 2 */}
          {/* <div className="grid gap-4 md:grid-cols-3 pb-4 mb-4 border-b border-[#D1D5DB]"> */}
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">Contact Person</span>
              <input
                name="contactPerson"
                value={form.contactPerson}
                readOnly
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                placeholder="Contact person"
              />
            </label>
          </div>

          <QuotationProductsEditor
            products={productRows}
            errors={errors}
            inventoryProducts={inventoryProducts}
            isLoadingProducts={isLoadingProducts}
            productLoadError={productLoadError}
            allowManualProducts={isRentQuotation}
            onChange={updateProductField}
            onSelectInventoryProduct={handleInventoryProductRowSelect}
            onSelectManualProduct={handleManualProductRowSelect}
            onAddProduct={addProduct}
            onRemoveProduct={removeProduct}
          />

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
              {/* <span className="text-xs font-semibold uppercase text-gray-500">Currency <span className="required-asterisk">*</span></span>
              <input
                name="currency"
                value={form.currency}
                onChange={handleChange}
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${errors.currency ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`}
                placeholder="Currency"
              /> */}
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
              {/* <input
                name="payment"
                value={form.payment}
                onChange={handleChange}
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${errors.payment ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`}
                placeholder="Payment terms"
              /> */}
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
              <span className="text-xs font-semibold uppercase text-gray-500">
                Expected Closure <span className="text-red-600">*</span>
              </span>
              <input
                name="expectedClosure"
                value={form.expectedClosure}
                onChange={handleChange}
                type="date"
                aria-invalid={Boolean(errors.expectedClosure)}
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
              <FieldError message={errors.expectedClosure} />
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
              {isSubmitting ? 'Submitting...' : 'Submit'}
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
