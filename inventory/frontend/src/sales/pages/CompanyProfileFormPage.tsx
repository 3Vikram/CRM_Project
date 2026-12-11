'use client'

import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Upload } from 'lucide-react'
import { fetchCompanyProfileById, createCompanyProfile, updateCompanyProfile, type CompanyProfilePayload, type CompanyProfileRecord } from '@/sales/lib/companyProfileApi'
import { PHONE_ERROR_MESSAGE, isValidPhoneNumber, sanitizePhoneInput } from '@/sales/lib/phone'
import { FieldError, fieldErrorClassName } from '@/sales/components/FieldError'

interface UploadFields {
  companyLogo: File | null
  documentLogo: File | null
  documentHeader: File | null
  documentFooter: File | null
}

const emptyForm: CompanyProfilePayload = {
  directorName: '',
  directorDesignation: '',
  companyName: '',
  branchName: '',
  branchCode: '',
  registeredAddress: '',
  address: '',
  city: '',
  state: '',
  pin: '',
  country: '',
  companyContactNo: '',
  website: '',
  email: '',
  documentHeaderRequired: false,
  documentFooterRequired: false,
  gstNo: '',
  panNo: '',
  bankName: '',
  accountHolderName: '',
  accountNo: '',
  ifscCode: '',
  swiftCode: '',
  cin: '',
  iec: '',
  quotationFormat: '',
  idNoFormat: '',
  opfFormat: '',
  poFormat: '',
  piFormat: '',
  invoiceFormat: '',
  prFormat: '',
  enquiryFormat: '',
  challanFormat: '',
}

export default function CompanyProfileFormPage() {
  const navigate = useNavigate()
  const { id } = useParams()
  const isEditing = Boolean(id)

  const [form, setForm] = useState<CompanyProfilePayload>(emptyForm)
  const [uploadFields, setUploadFields] = useState<UploadFields>({
    companyLogo: null,
    documentLogo: null,
    documentHeader: null,
    documentFooter: null,
  })
  const [existingProfile, setExistingProfile] = useState<CompanyProfileRecord | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [isSaving, setIsSaving] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [uploadTarget, setUploadTarget] = useState<keyof UploadFields | null>(null)

  useEffect(() => {
    if (!isEditing || !id) return

    const loadCompanyProfile = async () => {
      try {
        const response = await fetchCompanyProfileById(id)
        const companyProfile = response.data as CompanyProfileRecord
        setExistingProfile(companyProfile)
        setForm({
          directorName: companyProfile.directorName || '',
          directorDesignation: companyProfile.directorDesignation || '',
          companyName: companyProfile.companyName || '',
          branchName: companyProfile.branchName || '',
          branchCode: companyProfile.branchCode || '',
          registeredAddress: companyProfile.registeredAddress || '',
          address: companyProfile.address || '',
          city: companyProfile.city || '',
          state: companyProfile.state || '',
          pin: companyProfile.pin || '',
          country: companyProfile.country || '',
          companyContactNo: companyProfile.companyContactNo || '',
          website: companyProfile.website || '',
          email: companyProfile.email || '',
          documentHeaderRequired: companyProfile.documentHeaderRequired ?? false,
          documentFooterRequired: companyProfile.documentFooterRequired ?? false,
          gstNo: companyProfile.gstNo || '',
          panNo: companyProfile.panNo || '',
          bankName: companyProfile.bankName || '',
          accountHolderName: companyProfile.accountHolderName || '',
          accountNo: companyProfile.accountNo || '',
          ifscCode: companyProfile.ifscCode || '',
          swiftCode: companyProfile.swiftCode || '',
          cin: companyProfile.cin || '',
          iec: companyProfile.iec || '',
          quotationFormat: companyProfile.quotationFormat || '',
          idNoFormat: companyProfile.idNoFormat || '',
          opfFormat: companyProfile.opfFormat || '',
          poFormat: companyProfile.poFormat || '',
          piFormat: companyProfile.piFormat || '',
          invoiceFormat: companyProfile.invoiceFormat || '',
          prFormat: companyProfile.prFormat || '',
          enquiryFormat: companyProfile.enquiryFormat || '',
          challanFormat: companyProfile.challanFormat || '',
        })
      } catch (error) {
        console.error(error)
      }
    }

    void loadCompanyProfile()
  }, [id, isEditing])

  const handleChange = (field: keyof CompanyProfilePayload, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setFieldErrors((previous) => {
      const next = { ...previous }
      delete next[field]
      return next
    })
  }

  const handleFileSelect = (field: keyof UploadFields, file: File | null) => {
    setUploadFields((prev) => ({ ...prev, [field]: file }))
  }

  const onFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!uploadTarget) return
    const file = event.target.files?.[0] ?? null
    handleFileSelect(uploadTarget, file)
    event.target.value = ''
  }

  const removeUploadedFile = (field: keyof UploadFields) => {
    setUploadFields((prev) => ({ ...prev, [field]: null }))
  }

  const validateForm = () => {
    const errors: Record<string, string> = {}
    if (!form.directorName.trim()) errors.directorName = 'Director Name is required.'
    if (!form.directorDesignation.trim()) errors.directorDesignation = 'Director Designation is required.'
    if (!form.companyName.trim()) errors.companyName = 'Company Name is required.'
    if (!form.city.trim()) errors.city = 'City is required.'
    if (!form.state.trim()) errors.state = 'State is required.'
    if (!form.pin.trim()) errors.pin = 'PIN is required.'
    if (!form.country.trim()) errors.country = 'Country is required.'
    if (!form.website.trim()) errors.website = 'Website is required.'
    if (!form.email.trim()) errors.email = 'Email is required.'
    else if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = 'Please enter a valid email address.'
    const companyContactNo = form.companyContactNo?.trim() || ''
    if (companyContactNo && !isValidPhoneNumber(companyContactNo)) errors.companyContactNo = PHONE_ERROR_MESSAGE
    if (!form.gstNo.trim()) errors.gstNo = 'GST No. is required.'
    if (!form.panNo.trim()) errors.panNo = 'PAN No. is required.'
    if (!form.bankName.trim()) errors.bankName = 'Bank Name is required.'
    if (!form.accountHolderName.trim()) errors.accountHolderName = 'Account Holder Name is required.'
    if (!form.accountNo.trim()) errors.accountNo = 'Account No. is required.'
    if (!form.ifscCode.trim()) errors.ifscCode = 'IFSC Code is required.'
    if (!form.swiftCode.trim()) errors.swiftCode = 'Swift Code is required.'
    if (!form.cin.trim()) errors.cin = 'CIN is required.'
    if (!form.iec.trim()) errors.iec = 'IEC is required.'
    if (!form.quotationFormat.trim()) errors.quotationFormat = 'Quotation Format is required.'
    if (!form.idNoFormat.trim()) errors.idNoFormat = 'ID No. Format is required.'
    if (!form.opfFormat.trim()) errors.opfFormat = 'OPF Format is required.'
    if (!form.poFormat.trim()) errors.poFormat = 'PO Format is required.'
    if (!form.piFormat.trim()) errors.piFormat = 'PI Format is required.'
    if (!form.invoiceFormat.trim()) errors.invoiceFormat = 'Invoice Format is required.'
    if (!form.prFormat.trim()) errors.prFormat = 'PR Format is required.'
    if (!form.enquiryFormat.trim()) errors.enquiryFormat = 'Enquiry Format is required.'
    if (!form.challanFormat.trim()) errors.challanFormat = 'Challan Format is required.'
    return errors
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSubmitError(null)
    const validationErrors = validateForm()
    setFieldErrors(validationErrors)
    if (Object.keys(validationErrors).length > 0) {
      return
    }

    setSubmitError(null)
    setSubmitSuccess(null)
    setIsSaving(true)

    try {
      const files: Record<string, File | null> = {
        companyLogo: uploadFields.companyLogo,
        documentLogo: uploadFields.documentLogo,
        documentHeader: uploadFields.documentHeader,
        documentFooter: uploadFields.documentFooter,
      }

      if (isEditing && id) {
        await updateCompanyProfile(id, form, files)
        setSubmitSuccess('Company profile updated successfully.')
      } else {
        await createCompanyProfile(form, files)
        setSubmitSuccess('Company profile created successfully.')
      }
      navigate('/sales/company-profiles')
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Unable to save company profile.')
    } finally {
      setIsSaving(false)
    }
  }

  const uploadedPreview = (field: keyof UploadFields) => {
    const existingFile = existingProfile?.[field as keyof CompanyProfileRecord] as { filePath?: string; fileName?: string } | undefined
    const selectedFile = uploadFields[field]
    return selectedFile ? selectedFile.name : existingFile?.fileName || 'No file selected'
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button type="button" onClick={() => navigate('/sales/company-profiles')} className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
          <ArrowLeft className="h-4 w-4" />
          Back to Company Profiles
        </button>
      </div>

      <div className="rounded-lg border border-[#EFECE5] bg-white p-6 shadow-sm">
        <h1 className="crm-page-heading">{isEditing ? 'Edit Company Profile' : 'Add Company Profile'}</h1>

        <form onSubmit={handleSubmit} noValidate className="crm-form space-y-6">
          {submitError ? <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{submitError}</div> : null}
          {submitSuccess ? <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">{submitSuccess}</div> : null}

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Director Name <span className="required-asterisk">*</span></span>
              <input value={form.directorName} onChange={(event) => handleChange('directorName', event.target.value)} aria-invalid={Boolean(fieldErrors.directorName)} className={`crm-input ${fieldErrorClassName(fieldErrors.directorName)}`} placeholder="Enter director name" />
              <FieldError message={fieldErrors.directorName} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Director Designation <span className="required-asterisk">*</span></span>
              <input value={form.directorDesignation} onChange={(event) => handleChange('directorDesignation', event.target.value)} aria-invalid={Boolean(fieldErrors.directorDesignation)} className={`crm-input ${fieldErrorClassName(fieldErrors.directorDesignation)}`} placeholder="Enter director designation" />
              <FieldError message={fieldErrors.directorDesignation} />
            </label>
            <label className="block md:col-span-2">
              <span className="mb-1 block text-sm font-medium text-slate-700">Company Name <span className="required-asterisk">*</span></span>
              <input value={form.companyName} onChange={(event) => handleChange('companyName', event.target.value)} aria-invalid={Boolean(fieldErrors.companyName)} className={`crm-input ${fieldErrorClassName(fieldErrors.companyName)}`} placeholder="Enter company name" />
              <FieldError message={fieldErrors.companyName} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Branch Name</span>
              <input value={form.branchName} onChange={(event) => handleChange('branchName', event.target.value)} className="crm-input" placeholder="Enter branch name" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Branch Code</span>
              <input value={form.branchCode} onChange={(event) => handleChange('branchCode', event.target.value)} className="crm-input" placeholder="Enter branch code" />
            </label>
            <label className="block md:col-span-2">
              <span className="mb-1 block text-sm font-medium text-slate-700">Registered Address</span>
              <textarea value={form.registeredAddress} onChange={(event) => handleChange('registeredAddress', event.target.value)} className="crm-input" placeholder="Enter registered address" />
            </label>
            <label className="block md:col-span-2">
              <span className="mb-1 block text-sm font-medium text-slate-700">Address</span>
              <textarea value={form.address} onChange={(event) => handleChange('address', event.target.value)} className="crm-input" placeholder="Enter address" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">City <span className="required-asterisk">*</span></span>
              <input value={form.city} onChange={(event) => handleChange('city', event.target.value)} aria-invalid={Boolean(fieldErrors.city)} className={`crm-input ${fieldErrorClassName(fieldErrors.city)}`} placeholder="Enter city" />
              <FieldError message={fieldErrors.city} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">State <span className="required-asterisk">*</span></span>
              <input value={form.state} onChange={(event) => handleChange('state', event.target.value)} aria-invalid={Boolean(fieldErrors.state)} className={`crm-input ${fieldErrorClassName(fieldErrors.state)}`} placeholder="Enter state" />
              <FieldError message={fieldErrors.state} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">PIN <span className="required-asterisk">*</span></span>
              <input value={form.pin} onChange={(event) => handleChange('pin', event.target.value)} aria-invalid={Boolean(fieldErrors.pin)} className={`crm-input ${fieldErrorClassName(fieldErrors.pin)}`} placeholder="Enter PIN" inputMode="numeric" />
              <FieldError message={fieldErrors.pin} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Country <span className="required-asterisk">*</span></span>
              <input value={form.country} onChange={(event) => handleChange('country', event.target.value)} aria-invalid={Boolean(fieldErrors.country)} className={`crm-input ${fieldErrorClassName(fieldErrors.country)}`} placeholder="Enter country" />
              <FieldError message={fieldErrors.country} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Contact Number</span>
              <input type="tel" value={form.companyContactNo} onChange={(event) => handleChange('companyContactNo', sanitizePhoneInput(event.target.value))} inputMode="numeric" maxLength={10} aria-invalid={Boolean(fieldErrors.companyContactNo)} className={`crm-input ${fieldErrorClassName(fieldErrors.companyContactNo)}`} placeholder="Enter contact number" />
              <FieldError message={fieldErrors.companyContactNo} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Website <span className="required-asterisk">*</span></span>
              <input type="url" value={form.website} onChange={(event) => handleChange('website', event.target.value)} aria-invalid={Boolean(fieldErrors.website)} className={`crm-input ${fieldErrorClassName(fieldErrors.website)}`} placeholder="Enter website URL" />
              <FieldError message={fieldErrors.website} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Email <span className="required-asterisk">*</span></span>
              <input type="email" value={form.email} onChange={(event) => handleChange('email', event.target.value)} aria-invalid={Boolean(fieldErrors.email)} className={`crm-input ${fieldErrorClassName(fieldErrors.email)}`} placeholder="Enter email address" />
              <FieldError message={fieldErrors.email} />
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Company Logo</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setUploadTarget('companyLogo'); fileInputRef.current?.click() }} className="crm-button-secondary">
                  <Upload className="h-4 w-4" /> Upload
                </button>
                <span className="text-sm text-slate-600">{uploadedPreview('companyLogo')}</span>
              </div>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Document Logo</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setUploadTarget('documentLogo'); fileInputRef.current?.click() }} className="crm-button-secondary">
                  <Upload className="h-4 w-4" /> Upload
                </button>
                <span className="text-sm text-slate-600">{uploadedPreview('documentLogo')}</span>
              </div>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Document Header</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setUploadTarget('documentHeader'); fileInputRef.current?.click() }} className="crm-button-secondary">
                  <Upload className="h-4 w-4" /> Upload
                </button>
                <span className="text-sm text-slate-600">{uploadedPreview('documentHeader')}</span>
              </div>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Document Footer</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setUploadTarget('documentFooter'); fileInputRef.current?.click() }} className="crm-button-secondary">
                  <Upload className="h-4 w-4" /> Upload
                </button>
                <span className="text-sm text-slate-600">{uploadedPreview('documentFooter')}</span>
              </div>
            </label>
          </div>

          <input ref={fileInputRef} type="file" accept=".png,.jpg,.jpeg,.pdf,.doc,.docx" onChange={onFileInputChange} className="hidden" />

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">GST No. <span className="required-asterisk">*</span></span>
              <input value={form.gstNo} onChange={(event) => handleChange('gstNo', event.target.value)} aria-invalid={Boolean(fieldErrors.gstNo)} className={`crm-input ${fieldErrorClassName(fieldErrors.gstNo)}`} placeholder="Enter GST number" />
              <FieldError message={fieldErrors.gstNo} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">PAN No. <span className="required-asterisk">*</span></span>
              <input value={form.panNo} onChange={(event) => handleChange('panNo', event.target.value)} aria-invalid={Boolean(fieldErrors.panNo)} className={`crm-input ${fieldErrorClassName(fieldErrors.panNo)}`} placeholder="Enter PAN number" />
              <FieldError message={fieldErrors.panNo} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Bank Name <span className="required-asterisk">*</span></span>
              <input value={form.bankName} onChange={(event) => handleChange('bankName', event.target.value)} aria-invalid={Boolean(fieldErrors.bankName)} className={`crm-input ${fieldErrorClassName(fieldErrors.bankName)}`} placeholder="Enter bank name" />
              <FieldError message={fieldErrors.bankName} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Account Holder Name <span className="required-asterisk">*</span></span>
              <input value={form.accountHolderName} onChange={(event) => handleChange('accountHolderName', event.target.value)} aria-invalid={Boolean(fieldErrors.accountHolderName)} className={`crm-input ${fieldErrorClassName(fieldErrors.accountHolderName)}`} placeholder="Enter account holder name" />
              <FieldError message={fieldErrors.accountHolderName} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Account No. <span className="required-asterisk">*</span></span>
              <input value={form.accountNo} onChange={(event) => handleChange('accountNo', event.target.value)} aria-invalid={Boolean(fieldErrors.accountNo)} className={`crm-input ${fieldErrorClassName(fieldErrors.accountNo)}`} placeholder="Enter account number" />
              <FieldError message={fieldErrors.accountNo} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">IFSC Code <span className="required-asterisk">*</span></span>
              <input value={form.ifscCode} onChange={(event) => handleChange('ifscCode', event.target.value)} aria-invalid={Boolean(fieldErrors.ifscCode)} className={`crm-input ${fieldErrorClassName(fieldErrors.ifscCode)}`} placeholder="Enter IFSC code" />
              <FieldError message={fieldErrors.ifscCode} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Swift Code <span className="required-asterisk">*</span></span>
              <input value={form.swiftCode} onChange={(event) => handleChange('swiftCode', event.target.value)} aria-invalid={Boolean(fieldErrors.swiftCode)} className={`crm-input ${fieldErrorClassName(fieldErrors.swiftCode)}`} placeholder="Enter SWIFT code" />
              <FieldError message={fieldErrors.swiftCode} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">CIN <span className="required-asterisk">*</span></span>
              <input value={form.cin} onChange={(event) => handleChange('cin', event.target.value)} aria-invalid={Boolean(fieldErrors.cin)} className={`crm-input ${fieldErrorClassName(fieldErrors.cin)}`} placeholder="Enter CIN" />
              <FieldError message={fieldErrors.cin} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">IEC <span className="required-asterisk">*</span></span>
              <input value={form.iec} onChange={(event) => handleChange('iec', event.target.value)} aria-invalid={Boolean(fieldErrors.iec)} className={`crm-input ${fieldErrorClassName(fieldErrors.iec)}`} placeholder="Enter IEC" />
              <FieldError message={fieldErrors.iec} />
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block md:col-span-2">
              <span className="mb-1 block text-sm font-medium text-slate-700">Quotation Format <span className="required-asterisk">*</span></span>
              <input value={form.quotationFormat} onChange={(event) => handleChange('quotationFormat', event.target.value)} aria-invalid={Boolean(fieldErrors.quotationFormat)} className={`crm-input ${fieldErrorClassName(fieldErrors.quotationFormat)}`} placeholder="E.g. QTN-2024-###" />
              <FieldError message={fieldErrors.quotationFormat} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">ID No. Format <span className="required-asterisk">*</span></span>
              <input value={form.idNoFormat} onChange={(event) => handleChange('idNoFormat', event.target.value)} aria-invalid={Boolean(fieldErrors.idNoFormat)} className={`crm-input ${fieldErrorClassName(fieldErrors.idNoFormat)}`} placeholder="E.g. IDN-###" />
              <FieldError message={fieldErrors.idNoFormat} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">OPF Format <span className="required-asterisk">*</span></span>
              <input value={form.opfFormat} onChange={(event) => handleChange('opfFormat', event.target.value)} aria-invalid={Boolean(fieldErrors.opfFormat)} className={`crm-input ${fieldErrorClassName(fieldErrors.opfFormat)}`} placeholder="E.g. OPF-###" />
              <FieldError message={fieldErrors.opfFormat} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">PO Format <span className="required-asterisk">*</span></span>
              <input value={form.poFormat} onChange={(event) => handleChange('poFormat', event.target.value)} aria-invalid={Boolean(fieldErrors.poFormat)} className={`crm-input ${fieldErrorClassName(fieldErrors.poFormat)}`} placeholder="E.g. PO-###" />
              <FieldError message={fieldErrors.poFormat} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">PI Format <span className="required-asterisk">*</span></span>
              <input value={form.piFormat} onChange={(event) => handleChange('piFormat', event.target.value)} aria-invalid={Boolean(fieldErrors.piFormat)} className={`crm-input ${fieldErrorClassName(fieldErrors.piFormat)}`} placeholder="E.g. PI-###" />
              <FieldError message={fieldErrors.piFormat} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Invoice Format <span className="required-asterisk">*</span></span>
              <input value={form.invoiceFormat} onChange={(event) => handleChange('invoiceFormat', event.target.value)} aria-invalid={Boolean(fieldErrors.invoiceFormat)} className={`crm-input ${fieldErrorClassName(fieldErrors.invoiceFormat)}`} placeholder="E.g. INV-###" />
              <FieldError message={fieldErrors.invoiceFormat} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">PR Format <span className="required-asterisk">*</span></span>
              <input value={form.prFormat} onChange={(event) => handleChange('prFormat', event.target.value)} aria-invalid={Boolean(fieldErrors.prFormat)} className={`crm-input ${fieldErrorClassName(fieldErrors.prFormat)}`} placeholder="E.g. PR-###" />
              <FieldError message={fieldErrors.prFormat} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Enquiry Format <span className="required-asterisk">*</span></span>
              <input value={form.enquiryFormat} onChange={(event) => handleChange('enquiryFormat', event.target.value)} aria-invalid={Boolean(fieldErrors.enquiryFormat)} className={`crm-input ${fieldErrorClassName(fieldErrors.enquiryFormat)}`} placeholder="E.g. ENQ-###" />
              <FieldError message={fieldErrors.enquiryFormat} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Challan Format <span className="required-asterisk">*</span></span>
              <input value={form.challanFormat} onChange={(event) => handleChange('challanFormat', event.target.value)} aria-invalid={Boolean(fieldErrors.challanFormat)} className={`crm-input ${fieldErrorClassName(fieldErrors.challanFormat)}`} placeholder="E.g. CHL-###" />
              <FieldError message={fieldErrors.challanFormat} />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-4">
            <button type="submit" disabled={isSaving} className="rounded-lg bg-[#111827] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60">
              {isSaving ? 'Saving...' : isEditing ? 'Update Profile' : 'Create Profile'}
            </button>
            <button type="button" onClick={() => navigate('/sales/company-profiles')} className="rounded-lg border border-[#EFECE5] bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-[#F2F2F2]">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
