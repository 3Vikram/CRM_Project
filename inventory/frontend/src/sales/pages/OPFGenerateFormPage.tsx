'use client'

import { useEffect, useState, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Minus, Plus, X } from 'lucide-react'
import { Toast } from '@/sales/components/toast'
import { SearchableSelect } from '@/sales/components/SearchableSelect'
import { createOPF, fetchOPFById, updateOPF, type OPFProductRecord, type OPFRecord } from '@/sales/lib/opfApi'
import { fetchLeads, type LeadRecord } from '@/sales/lib/leadApi'
import { fetchCustomers, type CustomerApiRecord } from '@/sales/lib/customerApi'
import { fetchSuppliers, type SupplierRecord } from '@/sales/lib/supplierApi'
import { PHONE_ERROR_MESSAGE, isValidPhoneNumber, sanitizePhoneInput } from '@/sales/lib/phone'
import { FieldError, fieldErrorClassName } from '@/sales/components/FieldError'

const taxOptions = ['--Select--', 'CGST + SGST 5%', 'IGST 5%', 'CGST + SGST 12%', 'IGST 12%', 'CGST + SGST 18%', 'IGST 18%', 'CGST + SGST 28%', 'IGST 28%', 'EGST 0%']
const currencyOptions = ['Rupee ₹', 'Dollar $', 'Euro €', 'Pound £']
const amcOptions = ['Yes', 'No']
const paymentTermsOptions = ['--Select--', 'As per MSA', '100% Advance', '50% Advance and 50% After Delivery', '30 Days', '45 Days', '60 Days', '90 Days', 'Custom']

type OPFProductForm = {
  supplierName: string
  supplierContactPerson: string
  product: string
  description: string
  partNo: string
  quantity: string
  unitPrice: string
  vendorPrice: string
  tax: string
  startDate: string
  endDate: string
}

type OPFProductSource = Partial<OPFProductRecord> & {
  productName?: string
  productDescription?: string
  expectedVendorPrice?: string | number
}

const createEmptyProduct = (): OPFProductForm => ({
  supplierName: '',
  supplierContactPerson: '',
  product: '',
  description: '',
  partNo: '',
  quantity: '',
  unitPrice: '',
  vendorPrice: '',
  tax: '',
  startDate: '',
  endDate: '',
})

const toProductForm = (source: OPFProductSource = {}): OPFProductForm => ({
  supplierName: source.supplierName || '',
  supplierContactPerson: source.supplierContactPerson || '',
  product: source.product || source.productName || '',
  description: source.description || source.productDescription || '',
  partNo: source.partNo || '',
  quantity: source.quantity === undefined ? '' : String(source.quantity),
  unitPrice: source.unitPrice === undefined ? '' : String(source.unitPrice),
  vendorPrice: source.vendorPrice === undefined
    ? source.expectedVendorPrice === undefined ? '' : String(source.expectedVendorPrice)
    : String(source.vendorPrice),
  tax: source.tax || '',
  startDate: source.startDate ? source.startDate.split('T')[0] : '',
  endDate: source.endDate ? source.endDate.split('T')[0] : '',
})

const generateDocumentRowId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

interface DocumentUploadRow {
  id: string
  file: File | null
  error: string
}

const createDocumentUploadRow = (): DocumentUploadRow => ({
  id: generateDocumentRowId(),
  file: null,
  error: '',
})

const FormField = ({ label, required, error, children, className }: any) => (
  <div className={className || ''}>
    <label className="space-y-1">
      <span className="text-sm font-medium text-slate-700">
        {label} {required && <span className="text-red-500">*</span>}
      </span>
      {children}
      <FieldError message={error} />
    </label>
  </div>
)

export default function OPFGenerateFormPage() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const isEditMode = Boolean(id)
  const [isLoading, setIsLoading] = useState(false)
  const [isEditLoading, setIsEditLoading] = useState(isEditMode)
  const [toast, setToast] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const [leads, setLeads] = useState<LeadRecord[]>([])
  const [customers, setCustomers] = useState<CustomerApiRecord[]>([])
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([])

  // Section 1: Quotation Details
  const [quotationNumber, setQuotationNumber] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [contactPerson, setContactPerson] = useState('')

  // Section 2: Supplier/Product Details
  const [products, setProducts] = useState<OPFProductForm[]>([createEmptyProduct()])

  // Section 3: Service/Purchase/End User Details
  const [serviceName, setServiceName] = useState('')
  const [serviceCost, setServiceCost] = useState('')
  const [serviceTax, setServiceTax] = useState('')
  const [freightName, setFreightName] = useState('')
  const [freightCost, setFreightCost] = useState('')
  const [freightTax, setFreightTax] = useState('')
  const [wht, setWht] = useState('')
  const [conversionRate, setConversionRate] = useState('1')
  const [vendorCurrency, setVendorCurrency] = useState('Rupee ₹')
  const [eta, setEta] = useState('')
  const [customerPONo, setCustomerPONo] = useState('')
  const [customerPODate, setCustomerPODate] = useState('')
  const [amc, setAmc] = useState('')
  const [amcRenewalDate, setAmcRenewalDate] = useState('')
  const [notes, setNotes] = useState('')
  const [customerPaymentTerms, setCustomerPaymentTerms] = useState('')
  const [supplierPaymentTerms, setSupplierPaymentTerms] = useState('')
  const [enduserName, setEnduserName] = useState('')
  const [enduserEmail, setEnduserEmail] = useState('')
  const [enduserContact, setEnduserContact] = useState('')
  const [enduserAddress, setEnduserAddress] = useState('')
  const [billToAddress, setBillToAddress] = useState('')
  const [shipToAddress, setShipToAddress] = useState('')

  const clearFieldError = (field: string) => {
    setErrors((previous) => {
      if (!previous[field]) return previous
      const next = { ...previous }
      delete next[field]
      return next
    })
  }
  const [customerPOFile, setCustomerPOFile] = useState<File | null>(null)
  const [existingCustomerPOFile, setExistingCustomerPOFile] = useState<OPFRecord['customerPOFile']>(null)
  const [existingUploadedDocuments, setExistingUploadedDocuments] = useState<NonNullable<OPFRecord['uploadedDocuments']>>([])

  // Section 4: Documents (array of files)
  const [uploadedDocuments, setUploadedDocuments] = useState<DocumentUploadRow[]>([createDocumentUploadRow()])

  // Load data on mount
  useEffect(() => {
    const loadData = async () => {
      try {
        const [leadsRes, customersRes, suppliersRes] = await Promise.all([
          fetchLeads({ status: 'Proposal Sent', limit: 1000 }),
          fetchCustomers({ limit: 1000 }),
          fetchSuppliers({ limit: 1000 }),
        ])
        setLeads(leadsRes.data || [])
        setCustomers(customersRes.data || [])
        setSuppliers(suppliersRes.data || [])
      } catch (error) {
        setToast(error instanceof Error ? error.message : 'Failed to load data')
      }
    }
    void loadData()
  }, [])

  useEffect(() => {
    if (!id) {
      setIsEditLoading(false)
      return
    }

    const loadOPF = async () => {
      try {
        const opf = await fetchOPFById(id)
        if (!opf) throw new Error('OPF not found')

        const dateValue = (value?: string | null) => value ? value.split('T')[0] : ''
        setQuotationNumber(opf.quotationNumber || '')
        setCustomerName(opf.customerName || '')
        setContactPerson(opf.contactPerson || '')
        setProducts(opf.products?.length
          ? opf.products.map((item: OPFProductRecord) => toProductForm(item))
          : [toProductForm(opf)])
        setServiceName(opf.serviceName || '')
        setServiceCost(opf.serviceCost === undefined ? '' : String(opf.serviceCost))
        setServiceTax(opf.serviceTax === undefined ? '' : String(opf.serviceTax))
        setFreightName(opf.freightName || '')
        setFreightCost(opf.freightCost === undefined ? '' : String(opf.freightCost))
        setFreightTax(opf.freightTax === undefined ? '' : String(opf.freightTax))
        setWht(opf.wht === undefined ? '' : String(opf.wht))
        setConversionRate(opf.conversionRate === undefined ? '1' : String(opf.conversionRate))
        setVendorCurrency(opf.vendorCurrency || 'Rupee ₹')
        setEta(dateValue(opf.eta))
        setCustomerPONo(opf.customerPONo || '')
        setCustomerPODate(dateValue(opf.customerPODate))
        setAmc(opf.amc || '')
        setAmcRenewalDate(dateValue(opf.amcRenewalDate))
        setNotes(opf.notes || '')
        setCustomerPaymentTerms(opf.customerPaymentTerms || '')
        setSupplierPaymentTerms(opf.supplierPaymentTerms || '')
        setEnduserName(opf.enduserName || '')
        setEnduserEmail(opf.enduserEmail || '')
        setEnduserContact(opf.enduserContact || '')
        setEnduserAddress(opf.enduserAddress || '')
        setBillToAddress(opf.billToAddress || '')
        setShipToAddress(opf.shipToAddress || '')
        setExistingCustomerPOFile(opf.customerPOFile || null)
        setExistingUploadedDocuments(opf.uploadedDocuments || [])
        setUploadedDocuments([createDocumentUploadRow()])
      } catch (error) {
        setToast(error instanceof Error ? error.message : 'Failed to load OPF')
      } finally {
        setIsEditLoading(false)
      }
    }

    void loadOPF()
  }, [id])

  // Get unique product names from all data sources
  const productOptions = useMemo(() => {
    const products = new Set<string>()
    leads.forEach(lead => {
      lead.products?.forEach(p => {
        if (p.productName) products.add(p.productName)
      })
    })
    suppliers.forEach(s => {
      if (s.product) products.add(s.product)
    })
    return Array.from(products).sort()
  }, [leads, suppliers])

  // Handle quotation selection and auto-fill
  const handleQuotationChange = (value: string) => {
    setErrors({})
    clearFieldError('quotationNumber')
    clearFieldError('customerName')
    const quotationId = value
    const lead = leads.find(l => l.quotationId === quotationId && l.quotationId)

    console.log('Selected Quotation ID:', quotationId)
    console.log('Selected Lead:', lead)

    if (lead) {
      setQuotationNumber(lead.quotationId || '')
      setCustomerName(lead.companyName || '')
      setContactPerson(lead.contactPerson || '')
      setProducts(lead.products?.length
        ? lead.products.map((item) => toProductForm(item))
        : [createEmptyProduct()])
    } else {
      setQuotationNumber('')
      setCustomerName('')
      setContactPerson('')
      setProducts([createEmptyProduct()])
    }
  }

  // Handle supplier selection and auto-fill contact
  const handleSupplierChange = (index: number, value: string) => {
    clearFieldError('supplierName')
    clearFieldError('supplierContactPerson')
    const supplier = suppliers.find(s => s.supplierName === value)
    setProducts((current) => current.map((item, itemIndex) => itemIndex === index
      ? {
          ...item,
          supplierName: supplier?.supplierName || '',
          supplierContactPerson: supplier?.contactName || '',
        }
      : item))
    clearFieldError(`products.${index}.supplierName`)
    clearFieldError(`products.${index}.supplierContactPerson`)
  }

  const updateProduct = <K extends keyof OPFProductForm>(index: number, field: K, value: OPFProductForm[K]) => {
    setProducts((current) => current.map((item, itemIndex) => (
      itemIndex === index ? { ...item, [field]: value } : item
    )))
    clearFieldError(`products.${index}.${field}`)
  }

  const validate = () => {
    const newErrors: Record<string, string> = {}

    if (!quotationNumber.trim()) newErrors.quotationNumber = 'Quotation No is required'
    if (!customerName.trim()) newErrors.customerName = 'Customer Name is required'
    products.forEach((item, index) => {
      const prefix = `products.${index}.`
      if (!item.supplierName.trim()) newErrors[`${prefix}supplierName`] = 'Supplier Name is required'
      if (!item.supplierContactPerson.trim()) newErrors[`${prefix}supplierContactPerson`] = 'Supplier Contact Person is required'
      if (!item.product.trim()) newErrors[`${prefix}product`] = 'Product is required'
      if (!item.description.trim()) newErrors[`${prefix}description`] = 'Description is required'
      if (!item.quantity || Number(item.quantity) <= 0) newErrors[`${prefix}quantity`] = 'Quantity is required and must be > 0'
      if (!item.unitPrice || Number(item.unitPrice) < 0) newErrors[`${prefix}unitPrice`] = 'Unit Price is required'
      if (!item.vendorPrice || Number(item.vendorPrice) < 0) newErrors[`${prefix}vendorPrice`] = 'Vendor Price is required'
      if (!item.tax) newErrors[`${prefix}tax`] = 'Tax is required'
      if (!item.startDate) newErrors[`${prefix}startDate`] = 'Start Date is required'
      if (!item.endDate) newErrors[`${prefix}endDate`] = 'End Date is required'
    })
    if (!customerPONo.trim()) newErrors.customerPONo = 'Customer PO No is required'
    if (!customerPODate) newErrors.customerPODate = 'Customer PO Date is required'
    const hasNewDocument = uploadedDocuments.some((document) => document.file !== null)
    if (!hasNewDocument && existingUploadedDocuments.length === 0) {
      setUploadedDocuments((rows) => rows.map((row, index) => ({
        ...row,
        error: index === 0 ? 'At least one document is required' : '',
      })))
    } else {
      setUploadedDocuments((rows) => rows.map((row) => ({ ...row, error: '' })))
    }
    if (amc === 'Yes' && !amcRenewalDate) newErrors.amcRenewalDate = 'AMC Renewal Date is required'
    if (enduserContact.trim() && !isValidPhoneNumber(enduserContact)) newErrors.enduserContact = PHONE_ERROR_MESSAGE

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!validate()) {
      return
    }

    setIsLoading(true)
    try {
      const formData = new FormData()

      // Add all fields
      formData.append('quotationNumber', quotationNumber)
      formData.append('quotationId', quotationNumber) // Store the actual quotation ID
      console.log('Submitting OPF with quotationNumber:', quotationNumber, 'quotationId:', quotationNumber)
      formData.append('customerName', customerName)
      const selectedCustomer = customers.find((customer) =>
        (customer.companyName || customer.customerName || '').trim().toLowerCase() === customerName.trim().toLowerCase()
      )
      if (selectedCustomer?._id) formData.append('customerId', selectedCustomer._id)
      formData.append('contactPerson', contactPerson)
      formData.append('products', JSON.stringify(products))
      const firstProduct = products[0]
      formData.append('supplierName', firstProduct.supplierName)
      formData.append('supplierContactPerson', firstProduct.supplierContactPerson)
      formData.append('product', firstProduct.product)
      formData.append('description', firstProduct.description)
      formData.append('quantity', firstProduct.quantity)
      formData.append('unitPrice', firstProduct.unitPrice)
      formData.append('vendorPrice', firstProduct.vendorPrice)
      formData.append('tax', firstProduct.tax)
      formData.append('startDate', firstProduct.startDate)
      formData.append('endDate', firstProduct.endDate)
      formData.append('serviceName', serviceName)
      formData.append('serviceCost', serviceCost)
      formData.append('serviceTax', serviceTax)
      formData.append('freightName', freightName)
      formData.append('freightCost', freightCost)
      formData.append('freightTax', freightTax)
      formData.append('wht', wht)
      formData.append('conversionRate', conversionRate)
      formData.append('vendorCurrency', vendorCurrency)
      formData.append('eta', eta)
      formData.append('customerPONo', customerPONo)
      formData.append('customerPODate', customerPODate)
      formData.append('amc', amc)
      formData.append('amcRenewalDate', amcRenewalDate)
      formData.append('notes', notes)
      formData.append('customerPaymentTerms', customerPaymentTerms)
      formData.append('supplierPaymentTerms', supplierPaymentTerms)
      formData.append('enduserName', enduserName)
      formData.append('enduserEmail', enduserEmail)
      formData.append('enduserContact', enduserContact)
      formData.append('enduserAddress', enduserAddress)
      formData.append('billToAddress', billToAddress)
      formData.append('shipToAddress', shipToAddress)
      if (customerPOFile) formData.append('customerPOFile', customerPOFile)

      // Append all uploaded documents
      uploadedDocuments.forEach((document) => {
        if (document.file) {
          formData.append('uploadedDocuments', document.file)
        }
      })

      const wasEdit = isEditMode && Boolean(id)
      const response = wasEdit && id ? await updateOPF(id, formData) : await createOPF(formData)
      const savedOPFId = response?.data?._id || id
      if (!savedOPFId) throw new Error('OPF was saved, but its ID was not returned')
      navigate(`/sales/opf/${savedOPFId}?page=1`, {
        state: wasEdit ? { message: 'OPF updated successfully' } : undefined,
      })
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Failed to create OPF')
    } finally {
      setIsLoading(false)
    }
  }

  const handleReset = () => {
    setQuotationNumber('')
    setCustomerName('')
    setContactPerson('')
    setProducts([createEmptyProduct()])
    setServiceName('')
    setServiceCost('')
    setServiceTax('')
    setFreightName('')
    setFreightCost('')
    setFreightTax('')
    setWht('')
    setConversionRate('1')
    setVendorCurrency('Rupee ₹')
    setEta('')
    setCustomerPONo('')
    setCustomerPODate('')
    setAmc('')
    setAmcRenewalDate('')
    setNotes('')
    setCustomerPaymentTerms('')
    setSupplierPaymentTerms('')
    setEnduserName('')
    setEnduserEmail('')
    setEnduserContact('')
    setEnduserAddress('')
    setBillToAddress('')
    setShipToAddress('')
    setCustomerPOFile(null)
    setUploadedDocuments([createDocumentUploadRow()])
    setErrors({})
  }

  const handleAddDocumentRow = () => {
    setUploadedDocuments((rows) => [...rows, createDocumentUploadRow()])
  }

  const handleRemoveDocumentRow = (id: string) => {
    setUploadedDocuments((rows) => (
      rows.length > 1 ? rows.filter((row) => row.id !== id) : rows
    ))
  }

  const handleDocumentChange = (id: string, file: File | null) => {
    setUploadedDocuments((rows) => rows.map((row) => ({
      ...row,
      file: row.id === id ? file : row.file,
      error: file ? '' : row.error,
    })))
  }

  if (isEditLoading) return <div className="py-8 text-center text-gray-500">Loading OPF form...</div>

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate('/sales/opf')}
        className="inline-flex items-center gap-2 text-sm font-semibold text-[#111827] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to OPF
      </button>

      <div>
        <h1 className="crm-page-heading">Generate OPF</h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* SECTION 1: QUOTATION DETAILS */}
        <div className="rounded-lg border border-[#EFECE5] bg-white p-6 shadow-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <FormField label="Quotation No" required error={errors.quotationNumber}>
              <SearchableSelect
                value={quotationNumber}
                onChange={handleQuotationChange}
                options={leads
                  .filter((lead): lead is LeadRecord & { quotationId: string } => Boolean(lead.quotationId))
                  .map(lead => lead.quotationId)}
                placeholder="Select Quotation"
                error={errors.quotationNumber}
              />
            </FormField>

            <FormField label="Customer Name" required error={errors.customerName}>
              <input
                type="text"
                value={customerName}
                readOnly
                className="w-full rounded-lg border border-[#EFECE5] bg-gray-100 px-3 py-2.5 text-sm"
              />
            </FormField>

            <FormField label="Contact Person">
              <input
                type="text"
                value={contactPerson}
                readOnly
                className="w-full rounded-lg border border-[#EFECE5] bg-gray-100 px-3 py-2.5 text-sm"
              />
            </FormField>
          </div>
        </div>

        <div className="border-b border-gray-300"></div>

        {/* SECTION 2: SUPPLIER/PRODUCT DETAILS */}
        <div className="rounded-lg border border-[#EFECE5] bg-white p-6 shadow-sm">
          {products.map((item, index) => {
            const error = (field: keyof OPFProductForm) => errors[`products.${index}.${field}`]

            return (
              <div key={index} className={index > 0 ? 'mt-6 border-t border-[#EFECE5] pt-6' : ''}>
                {products.length > 1 && <h3 className="mb-4 text-sm font-semibold text-slate-700">Product Details {index + 1}</h3>}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <FormField label="Supplier Name" required error={error('supplierName')}>
              <SearchableSelect
                value={item.supplierName}
                onChange={(value) => handleSupplierChange(index, value)}
                options={suppliers.map(supplier => supplier.supplierName)}
                placeholder="Select Supplier"
                error={error('supplierName')}
              />
            </FormField>

            <FormField label="Supplier Contact Person" required error={error('supplierContactPerson')}>
              <input
                type="text"
                value={item.supplierContactPerson}
                onChange={(e) => updateProduct(index, 'supplierContactPerson', e.target.value)}
                className={`w-full rounded-lg border px-3 py-2.5 text-sm ${
                  error('supplierContactPerson') ? 'border-red-500' : 'border-[#EFECE5]'
                } bg-white focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]`}
              />
            </FormField>

            <FormField label="Product" required error={error('product')}>
              <SearchableSelect
                value={item.product}
                onChange={(value) => updateProduct(index, 'product', value)}
                options={productOptions}
                placeholder="Select or search product"
                error={error('product')}
              />
            </FormField>

            <FormField label="Description" required error={error('description')}>
              <input
                type="text"
                value={item.description}
                onChange={(e) => updateProduct(index, 'description', e.target.value)}
                className={`w-full rounded-lg border px-3 py-2.5 text-sm ${
                  error('description') ? 'border-red-500' : 'border-[#EFECE5]'
                } bg-white focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]`}
              />
            </FormField>

            <FormField label="Quantity" required error={error('quantity')}>
              <input
                type="number"
                value={item.quantity}
                onChange={(e) => updateProduct(index, 'quantity', e.target.value)}
                step="0.01"
                className={`w-full rounded-lg border px-3 py-2.5 text-sm ${
                  error('quantity') ? 'border-red-500' : 'border-[#EFECE5]'
                } bg-white focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]`}
              />
            </FormField>

            <FormField label="Unit Price" required error={error('unitPrice')}>
              <input
                type="number"
                value={item.unitPrice}
                onChange={(e) => updateProduct(index, 'unitPrice', e.target.value)}
                step="0.01"
                className={`w-full rounded-lg border px-3 py-2.5 text-sm ${
                  error('unitPrice') ? 'border-red-500' : 'border-[#EFECE5]'
                } bg-white focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]`}
              />
            </FormField>

            <FormField label="Vendor Price" required error={error('vendorPrice')}>
              <input
                type="number"
                value={item.vendorPrice}
                onChange={(e) => updateProduct(index, 'vendorPrice', e.target.value)}
                step="0.01"
                className={`w-full rounded-lg border px-3 py-2.5 text-sm ${
                  error('vendorPrice') ? 'border-red-500' : 'border-[#EFECE5]'
                } bg-white focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]`}
              />
            </FormField>

            <FormField label="Tax" required error={error('tax')}>
              <SearchableSelect
                value={item.tax}
                onChange={(value) => updateProduct(index, 'tax', value)}
                options={taxOptions.filter(option => option !== '--Select--')}
                placeholder="Select tax option"
                error={error('tax')}
              />
            </FormField>

            <FormField label="Start Date" required error={error('startDate')}>
              <input
                type="date"
                value={item.startDate}
                onChange={(e) => updateProduct(index, 'startDate', e.target.value)}
                className={`w-full rounded-lg border px-3 py-2.5 text-sm ${
                  error('startDate') ? 'border-red-500' : 'border-[#EFECE5]'
                } bg-white focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]`}
              />
            </FormField>

            <FormField label="End Date" required error={error('endDate')}>
              <input
                type="date"
                value={item.endDate}
                onChange={(e) => updateProduct(index, 'endDate', e.target.value)}
                className={`w-full rounded-lg border px-3 py-2.5 text-sm ${
                  error('endDate') ? 'border-red-500' : 'border-[#EFECE5]'
                } bg-white focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]`}
              />
            </FormField>
                </div>
              </div>
            )
          })}
        </div>

        <div className="border-b border-gray-300"></div>

        {/* SECTION 3: SERVICE/PURCHASE/END USER DETAILS */}
        <div className="rounded-lg border border-[#EFECE5] bg-white p-6 shadow-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <FormField label="Service Name">
              <input
                type="text"
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Service Cost">
              <input
                type="number"
                value={serviceCost}
                onChange={(e) => setServiceCost(e.target.value)}
                step="0.01"
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Service Tax (%)">
              <input
                type="number"
                value={serviceTax}
                onChange={(e) => setServiceTax(e.target.value)}
                step="0.01"
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Freight Name">
              <input
                type="text"
                value={freightName}
                onChange={(e) => setFreightName(e.target.value)}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Freight Cost">
              <input
                type="number"
                value={freightCost}
                onChange={(e) => setFreightCost(e.target.value)}
                step="0.01"
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Freight Tax (%)">
              <input
                type="number"
                value={freightTax}
                onChange={(e) => setFreightTax(e.target.value)}
                step="0.01"
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="WHT (%)">
              <input
                type="number"
                value={wht}
                onChange={(e) => setWht(e.target.value)}
                step="0.01"
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Conversion Rate">
              <input
                type="number"
                value={conversionRate}
                onChange={(e) => setConversionRate(e.target.value)}
                step="0.01"
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Vendor Currency">
              <select
                value={vendorCurrency}
                onChange={(e) => setVendorCurrency(e.target.value)}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              >
                {currencyOptions.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </FormField>

            <FormField label="ETA">
              <input
                type="date"
                value={eta}
                onChange={(e) => setEta(e.target.value)}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Customer PO No" required error={errors.customerPONo}>
              <input
                type="text"
                value={customerPONo}
                onChange={(e) => {
                  setCustomerPONo(e.target.value)
                  clearFieldError('customerPONo')
                }}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Customer PO Date" required error={errors.customerPODate}>
              <input
                type="date"
                value={customerPODate}
                onChange={(e) => {
                  setCustomerPODate(e.target.value)
                  clearFieldError('customerPODate')
                }}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Customer PO File">
              <input
                type="file"
                onChange={(e) => setCustomerPOFile(e.target.files?.[0] || null)}
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm"
              />
              {existingCustomerPOFile?.fileName && !customerPOFile && (
                <p className="mt-1 text-xs text-slate-500">Saved file: {existingCustomerPOFile.fileName}</p>
              )}
            </FormField>

            <FormField label="AMC">
              <select
                value={amc}
                onChange={(e) => {
                  setAmc(e.target.value)
                  // Clear AMC Renewal Date if AMC is set to "No"
                  if (e.target.value !== 'Yes') {
                    setAmcRenewalDate('')
                  }
                }}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              >
                <option value="">Select</option>
                {amcOptions.map(a => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </FormField>

            {amc === 'Yes' && (
              <FormField label="AMC Renewal Date" required error={errors.amcRenewalDate}>
                <input
                  type="date"
                  value={amcRenewalDate}
                  onChange={(e) => {
                    setAmcRenewalDate(e.target.value)
                    clearFieldError('amcRenewalDate')
                  }}
                  className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
                />
              </FormField>
            )}

            <FormField label="Notes">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Customer Payment Terms">
              <select
                value={customerPaymentTerms}
                onChange={(e) => setCustomerPaymentTerms(e.target.value)}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              >
                {paymentTermsOptions.map((t, index) => (
                  <option key={t} value={index === 0 ? '' : t}>{t}</option>
                ))}
              </select>
            </FormField>

            <FormField label="Supplier Payment Terms">
              <select
                value={supplierPaymentTerms}
                onChange={(e) => setSupplierPaymentTerms(e.target.value)}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              >
                {paymentTermsOptions.map((t, index) => (
                  <option key={t} value={index === 0 ? '' : t}>{t}</option>
                ))}
              </select>
            </FormField>

            <FormField label="Enduser Name">
              <input
                type="text"
                value={enduserName}
                onChange={(e) => setEnduserName(e.target.value)}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Enduser Email">
              <input
                type="email"
                value={enduserEmail}
                onChange={(e) => setEnduserEmail(e.target.value)}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Enduser Contact" error={errors.enduserContact}>
              <input
                type="text"
                value={enduserContact}
                onChange={(e) => {
                  setEnduserContact(sanitizePhoneInput(e.target.value))
                  setErrors((previous) => {
                    const next = { ...previous }
                    delete next.enduserContact
                    return next
                  })
                }}
                inputMode="numeric"
                maxLength={10}
                aria-invalid={Boolean(errors.enduserContact)}
                className={`w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD] ${fieldErrorClassName(errors.enduserContact)}`}
              />
            </FormField>

            <FormField label="Enduser Address">
              <textarea
                value={enduserAddress}
                onChange={(e) => setEnduserAddress(e.target.value)}
                rows={2}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Bill To Address">
              <textarea
                value={billToAddress}
                onChange={(e) => setBillToAddress(e.target.value)}
                rows={2}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>

            <FormField label="Ship To Address">
              <textarea
                value={shipToAddress}
                onChange={(e) => setShipToAddress(e.target.value)}
                rows={2}
                className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]"
              />
            </FormField>
          </div>
        </div>

        <div className="border-b border-gray-300"></div>

        {/* DOCUMENT UPLOADS */}
        <div className="rounded-lg border border-[#EFECE5] bg-white p-6 shadow-sm">
          <div className="space-y-3">
            {existingUploadedDocuments.length > 0 && (
              <p className="text-xs text-slate-500">
                Saved documents: {existingUploadedDocuments.map((document) => document.fileName).filter(Boolean).join(', ')}
              </p>
            )}
            {uploadedDocuments.map((document) => (
              <div key={document.id} className="flex items-end gap-3">
                <div className="flex-1">
                  <label className="block text-sm font-medium text-gray-700 mb-2">Upload Document <span className="text-red-500">*</span></label>
                  <input
                    type="file"
                    onChange={(e) => handleDocumentChange(document.id, e.target.files?.[0] || null)}
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    className="w-full rounded-lg border border-[#EFECE5] bg-white px-3 py-2.5 text-sm"
                  />
                  {document.error && <p className="mt-1 text-xs text-red-600">{document.error}</p>}
                </div>
                <button
                  type="button"
                  onClick={handleAddDocumentRow}
                  className="inline-flex items-center justify-center rounded-lg bg-green-600 p-2.5 text-white hover:bg-green-700 transition"
                  title="Add Document"
                >
                  <Plus className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveDocumentRow(document.id)}
                  disabled={uploadedDocuments.length === 1}
                  className="inline-flex items-center justify-center rounded-lg bg-red-600 p-2.5 text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-gray-300"
                  title="Remove Document"
                  aria-label="Remove document upload field"
                >
                  <Minus className="h-5 w-5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="border-b border-gray-300"></div>
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-lg bg-[#111827] px-6 py-2.5 text-sm font-medium text-white transition hover:bg-[#1E293B] disabled:opacity-50"
          >
            Submit
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={isLoading}
            className="rounded-lg border border-[#EFECE5] bg-white px-6 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-[#F2EFE8]"
          >
            Reset
          </button>
        </div>
      </form>

      {toast && <Toast message={toast} type="info" onClose={() => setToast(null)} />}
    </div>
  )
}
