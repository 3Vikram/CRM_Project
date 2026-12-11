'use client'

import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Plus, RefreshCcw, Save, Upload } from 'lucide-react'
import { Country, State, City } from 'country-state-city'
import Select from 'react-select'
import { SalesTabs } from '@/sales/components/SalesTabs'
import {
  createCustomer,
  fetchCustomerById,
  updateCustomer,
  type CustomerApiRecord,
  type CustomerPayload,
} from '@/sales/lib/customerApi'
import { ACCOUNT_TYPE_OPTIONS } from '@/sales/lib/accountTypes'
import { PHONE_ERROR_MESSAGE, isValidPhoneNumber, sanitizePhoneInput } from '@/sales/lib/phone'
import { FieldError, fieldErrorClassName } from '@/sales/components/FieldError'
const generateId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

interface ContactItem {
  id: string
  contactType: string
  name: string
  email: string
  phone: string
  designation: string
}

interface DocumentItem {
  id: string
  fileName: string
  fileType: string
  size: number
  file?: File
}

interface CustomerFormState {
  companyName: string
  industry: string
  state: string
  gstNumber: string
  billingAddressLine: string
  billingCountry: string
  billingState: string
  billingCity: string
  billingArea: string
  billingPinCode: string
  billingContactNumber: string
  billingEmail: string
  status: 'Active' | 'Inactive'
  accountType: string
  notes: string
  contacts: ContactItem[]
  documents: DocumentItem[]
}

interface LocationOption {
  name: string
  code?: string
  isoCode?: string
  countryCode?: string
  stateCode?: string
}

interface SelectOption {
  label: string
  value: string
  code?: string
  isoCode?: string
  countryCode?: string
  stateCode?: string
}

type SectionKey = 'company' | 'billing' | 'contact' | 'documents'
const FORM_STEPS: Array<{ key: SectionKey; title: string }> = [
  { key: 'company', title: 'Company Info' },
  { key: 'billing', title: 'Billing' },
  { key: 'contact', title: 'Contact' },
  { key: 'documents', title: 'Documents' },
]

const contactTypeOptions = ['Accounts', 'Production', 'Marketing', 'Finance', 'Management']
const natureOfBusinessOptions = [
  'Auto',
  'Education',
  'Fashion/ clothing',
  'Govt',
  'Hardware Seller',
  'IT',
  'ITES',
  'Manufacturing',
  'Realestate',
  'Reseller',
]

const toSelectOptions = (values: string[]): SelectOption[] =>
  values.map((value) => ({ label: value, value }))

const natureOfBusinessSelectOptions = toSelectOptions(natureOfBusinessOptions)
const accountTypeSelectOptions = toSelectOptions(ACCOUNT_TYPE_OPTIONS)

const selectStyles = {
  control: (base: Record<string, unknown>, state: { isFocused: boolean }) => ({
    ...base,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: '44px',
    borderRadius: '0.5rem',
    borderColor: state.isFocused ? '#111827' : '#e2e8f0',
    boxShadow: 'none',
    '&:hover': {
      borderColor: '#111827',
    },
    backgroundColor: '#ffffff',
    paddingLeft: '12px',
  }),
  valueContainer: (base: Record<string, unknown>) => ({ ...base, minWidth: 0, padding: 0 }),
  indicatorsContainer: (base: Record<string, unknown>) => ({
    ...base,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginLeft: 'auto',
  }),
  placeholder: (base: Record<string, unknown>) => ({ ...base, color: '#94a3b8', fontSize: '15px' }),
  singleValue: (base: Record<string, unknown>) => ({ ...base, color: '#0f172a', fontSize: '15px' }),
  menu: (base: Record<string, unknown>) => ({ ...base, zIndex: 50, borderRadius: '0.5rem', overflow: 'hidden', border: '1px solid #EFECE5' }),
  menuPortal: (base: Record<string, unknown>) => ({ ...base, zIndex: 9999 }),
  option: (base: Record<string, unknown>, state: { isFocused: boolean; isSelected: boolean }) => ({
    ...base,
    backgroundColor: state.isSelected || state.isFocused ? 'var(--select-highlight)' : '#ffffff',
    color: '#1f1d1a',
  }),
}

const getSelectStyles = (hasError = false) => ({
  ...selectStyles,
  control: (base: Record<string, unknown>, state: { isFocused: boolean }) => {
    const control = selectStyles.control(base, state)
    return {
      ...control,
      borderColor: hasError ? '#dc2626' : control.borderColor,
      '&:hover': { borderColor: hasError ? '#dc2626' : '#111827' },
    }
  },
})

const filterByInput = (option: { label: string }, inputValue: string) => {
  return option.label.toLowerCase().includes(inputValue.toLowerCase())
}

const emptyForm: CustomerFormState = {
  companyName: '',
  industry: '',
  state: '',
  gstNumber: '',
  billingAddressLine: '',
  billingCountry: '',
  billingState: '',
  billingCity: '',
  billingArea: '',
  billingPinCode: '',
  billingContactNumber: '',
  billingEmail: '',
  status: 'Active',
  accountType: '',
  notes: '',
  contacts: [
    {
      id: generateId(),
      contactType: 'Accounts',
      name: '',
      email: '',
      phone: '',
      designation: '',
    },
  ],
  documents: [],
}

export default function CustomerFormPage() {
  const navigate = useNavigate()
  const { id } = useParams()
  const isEditing = Boolean(id)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [form, setForm] = useState<CustomerFormState>(emptyForm)
  const [activeSection, setActiveSection] = useState<SectionKey>('company')
  const [savedShippingAddress, setSavedShippingAddress] = useState<CustomerApiRecord['shipToAddress'] | null>(null)
  const [savedShipToSameAsBilling, setSavedShipToSameAsBilling] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [countries, setCountries] = useState<LocationOption[]>([])
  const [states, setStates] = useState<LocationOption[]>([])
  const [cities, setCities] = useState<LocationOption[]>([])
  const [companyStateOptions, setCompanyStateOptions] = useState<SelectOption[]>([])

  useEffect(() => {
    const allCountries = Country.getAllCountries()
      .map((country) => ({
        name: country.name,
        code: country.isoCode,
        isoCode: country.isoCode,
      }))
      .sort((left, right) => left.name.localeCompare(right.name))

    const allStates = State.getStatesOfCountry('IN')
      .map((state) => ({
        label: state.name,
        value: state.name,
        code: state.isoCode,
        isoCode: state.isoCode,
        countryCode: state.countryCode,
      }))
      .sort((left, right) => left.label.localeCompare(right.label))

    setCountries(allCountries)
    setCompanyStateOptions(allStates)
  }, [])

  useEffect(() => {
    if (!form.billingCountry) {
      setStates([])
      setCities([])
      return
    }

    const selectedCountry = countries.find((entry) => entry.name === form.billingCountry)
    if (!selectedCountry?.isoCode) {
      setStates([])
      setCities([])
      return
    }

    const countryStates = State.getStatesOfCountry(selectedCountry.isoCode)
      .map((state) => ({
        name: state.name,
        code: state.isoCode,
        isoCode: state.isoCode,
        countryCode: state.countryCode,
      }))
      .sort((left, right) => left.name.localeCompare(right.name))

    setStates(countryStates)
    setCities([])
  }, [countries, form.billingCountry])

  useEffect(() => {
    if (!form.billingState) {
      setCities([])
      return
    }

    const selectedCountry = countries.find((entry) => entry.name === form.billingCountry)
    const selectedState = states.find((entry) => entry.name === form.billingState)
    if (!selectedCountry?.isoCode || !selectedState?.isoCode) {
      setCities([])
      return
    }

    const stateCities = City.getCitiesOfState(selectedCountry.isoCode, selectedState.isoCode)
      .map((city) => ({
        name: city.name,
        code: city.stateCode,
        isoCode: city.stateCode,
        countryCode: city.countryCode,
        stateCode: city.stateCode,
      }))
      .sort((left, right) => left.name.localeCompare(right.name))

    setCities(stateCities)
  }, [countries, form.billingCountry, form.billingState, states])

  useEffect(() => {
    if (!isEditing) return

    const loadCustomer = async () => {
      try {
        const response = await fetchCustomerById(id as string)
        const customer = response.data as CustomerApiRecord
        const primaryContact = customer.contacts?.[0]
        setForm({
          companyName: customer.companyName || customer.customerName || '',
          industry: customer.industry || '',
          state: customer.state || '',
          gstNumber: customer.gstNumber || '',
          billingAddressLine: customer.billToAddress?.addressLine1 || '',
          billingCountry: customer.billToAddress?.country || '',
          billingState: customer.billToAddress?.state || '',
          billingCity: customer.billToAddress?.city || '',
          billingArea: customer.billToAddress?.area || '',
          billingPinCode: customer.billToAddress?.pincode || '',
          billingContactNumber: customer.phone || primaryContact?.phone || '',
          billingEmail: customer.email || primaryContact?.email || '',
          status: customer.status || 'Active',
          accountType: customer.accountType || 'Individual',
          notes: customer.notes || '',
          contacts: (customer.contacts?.length ? customer.contacts : [primaryContact]).filter(Boolean).map((contact, index) => ({
            id: `${contact?.name || 'contact'}-${index}`,
            contactType: 'Accounts',
            name: contact?.name || '',
            email: contact?.email || '',
            phone: contact?.phone || '',
            designation: contact?.designation || '',
          })),
          documents: [],
        })
        setSavedShippingAddress(customer.shipToAddress || null)
        setSavedShipToSameAsBilling(customer.shipToSameAsBilling ?? true)
      } catch (error) {
        console.error(error)
      }
    }

    void loadCustomer()
  }, [id, isEditing])

  const handleFieldChange = (field: keyof Omit<CustomerFormState, 'contacts' | 'documents'>, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setFieldErrors((previous) => {
      const next = { ...previous }
      delete next[field]
      return next
    })
  }

  const handleCountryChange = (value: string) => {
    setFieldErrors((previous) => {
      const next = { ...previous }
      delete next.billingCountry
      return next
    })
    setForm((prev) => ({
      ...prev,
      billingCountry: value,
      billingState: '',
      billingCity: '',
      billingArea: '',
      billingPinCode: '',
    }))
  }

  const handleStateChange = (value: string) => {
    setFieldErrors((previous) => {
      const next = { ...previous }
      delete next.billingState
      return next
    })
    setForm((prev) => ({
      ...prev,
      billingState: value,
      billingCity: '',
      billingArea: '',
      billingPinCode: '',
    }))
  }

  const handleCityChange = (value: string) => {
    setFieldErrors((previous) => {
      const next = { ...previous }
      delete next.billingCity
      return next
    })
    setForm((prev) => ({
      ...prev,
      billingCity: value,
      billingArea: '',
      billingPinCode: '',
    }))
  }

  const handleContactChange = (index: number, field: keyof ContactItem, value: string) => {
    const contact = form.contacts[index]
    if (contact) {
      setFieldErrors((previous) => {
        const next = { ...previous }
        delete next[`contacts.${contact.id}.${field}`]
        return next
      })
    }
    setForm((prev) => ({
      ...prev,
      contacts: prev.contacts.map((contact, contactIndex) => (contactIndex === index ? { ...contact, [field]: value } : contact)),
    }))
  }

  const addContact = () => {
    setForm((prev) => ({
      ...prev,
      contacts: [
        ...prev.contacts,
        {
          id: generateId(),
          contactType: 'Accounts',
          name: '',
          email: '',
          phone: '',
          designation: '',
        },
      ],
    }))
  }

  const removeContact = (index: number) => {
    const contact = form.contacts[index]
    if (contact) {
      setFieldErrors((previous) => Object.fromEntries(
        Object.entries(previous).filter(([key]) => !key.startsWith(`contacts.${contact.id}.`))
      ))
    }
    setForm((prev) => ({
      ...prev,
      contacts: prev.contacts.filter((_, contactIndex) => contactIndex !== index),
    }))
  }

  const handleDocumentUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || [])
    if (!files.length) return

    const documents = files.map((file) => ({
      id: generateId(),
      fileName: file.name,
      fileType: file.type || file.name.split('.').pop() || 'unknown',
      size: file.size,
      file,
    }))

    setForm((prev) => ({ ...prev, documents: [...prev.documents, ...documents] }))
    event.target.value = ''
  }

  const resetForm = () => {
    setForm({
      ...emptyForm,
      contacts: [
        {
          id: generateId(),
          contactType: 'Accounts',
          name: '',
          email: '',
          phone: '',
          designation: '',
        },
      ],
    })
    setActiveSection('company')
    setSubmitError(null)
    setFieldErrors({})
  }

  const validateForm = () => {
    const errors: Record<string, string> = {}
    if (!form.companyName.trim()) errors.companyName = 'Company Name is required.'
    if (!form.state.trim()) errors.state = 'State is required.'
    if (!form.billingAddressLine.trim()) errors.billingAddressLine = 'Address Line is required.'
    if (!form.billingCountry.trim()) errors.billingCountry = 'Country is required.'
    if (!form.billingState.trim()) errors.billingState = 'State is required.'
    if (!form.billingCity.trim()) errors.billingCity = 'City is required.'
    if (!form.billingArea.trim()) errors.billingArea = 'Area is required.'
    if (!form.billingPinCode.trim()) errors.billingPinCode = 'Pin Code is required.'
    if (!form.billingContactNumber.trim()) errors.billingContactNumber = 'Contact Number is required.'
    else if (!isValidPhoneNumber(form.billingContactNumber)) errors.billingContactNumber = PHONE_ERROR_MESSAGE
    if (!form.billingEmail.trim()) errors.billingEmail = 'Email Address is required.'
    else if (!/^\S+@\S+\.\S+$/.test(form.billingEmail.trim())) errors.billingEmail = 'Please enter a valid email address.'

    form.contacts.forEach((contact) => {
      if (!contact.contactType.trim()) errors[`contacts.${contact.id}.contactType`] = 'Contact Type is required.'
      if (!contact.name.trim()) errors[`contacts.${contact.id}.name`] = 'Name is required.'
      if (!contact.email.trim()) errors[`contacts.${contact.id}.email`] = 'Email ID is required.'
      else if (!/^\S+@\S+\.\S+$/.test(contact.email.trim())) errors[`contacts.${contact.id}.email`] = 'Please enter a valid email address.'
      if (!contact.phone.trim()) errors[`contacts.${contact.id}.phone`] = 'Contact Number is required.'
      else if (!isValidPhoneNumber(contact.phone)) errors[`contacts.${contact.id}.phone`] = PHONE_ERROR_MESSAGE
    })

    return errors
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSubmitError(null)
    const validationErrors = validateForm()
    setFieldErrors(validationErrors)
    const firstInvalidField = Object.keys(validationErrors)[0]
    if (firstInvalidField) {
      setActiveSection(firstInvalidField.startsWith('billing') ? 'billing' : firstInvalidField.startsWith('contacts.') ? 'contact' : 'company')
      return
    }

    setSubmitError(null)
    setIsSaving(true)

    const payload: CustomerPayload = {
      companyName: form.companyName,
      industry: form.industry,
      customerName: form.companyName,
      email: form.billingEmail,
      phone: form.billingContactNumber,
      status: form.status,
      notes: form.notes,
      state: form.state,
      gstNumber: form.gstNumber.trim(),
      accountType: form.accountType || 'Individual',
      contacts: form.contacts.map((contact) => ({
        contactType: contact.contactType,
        name: contact.name,
        email: contact.email,
        phone: contact.phone,
        designation: contact.designation,
      })),
      billToAddress: {
        addressLine1: form.billingAddressLine,
        area: form.billingArea,
        country: form.billingCountry,
        state: form.billingState,
        city: form.billingCity,
        pincode: form.billingPinCode,
      },
      shipToSameAsBilling: isEditing ? savedShipToSameAsBilling : true,
      shipToAddress: isEditing && savedShippingAddress ? {
        addressLine1: savedShippingAddress.addressLine1 || '',
        area: savedShippingAddress.area || '',
        country: savedShippingAddress.country || '',
        state: savedShippingAddress.state || '',
        city: savedShippingAddress.city || '',
        pincode: savedShippingAddress.pincode || '',
      } : {
        addressLine1: form.billingAddressLine,
        area: form.billingArea,
        country: form.billingCountry,
        state: form.billingState,
        city: form.billingCity,
        pincode: form.billingPinCode,
      },
      documents: form.documents.map((document) => ({
        fileName: document.fileName,
        filePath: '',
        documentType: document.fileType,
        mimeType: document.fileType,
        size: document.size,
      })),
    }

    const files = form.documents.map((document) => document.file).filter((file): file is File => Boolean(file))

    try {
      if (isEditing) {
        await updateCustomer(id as string, payload, files)
      } else {
        await createCustomer(payload, files)
      }
      navigate('/sales/customers')
    } catch (error) {
      console.error(error)
      setSubmitError(error instanceof Error ? error.message : 'Something went wrong while saving the customer.')
    } finally {
      setIsSaving(false)
    }
  }

  const sectionErrorCount = (section: SectionKey) => Object.keys(fieldErrors).filter((key) =>
    section === 'billing' ? key.startsWith('billing')
      : section === 'contact' ? key.startsWith('contacts.')
        : section === 'company' ? key === 'companyName' || key === 'state'
          : key.startsWith('documents')
  ).length

  return (
    <div className="customer-form w-full rounded-xl border border-[#EFECE5] bg-white p-4 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <button onClick={() => navigate('/sales/customers')} className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#111827]">
            <ArrowLeft className="h-4 w-4" />
            Back to Customer List
          </button>
          <h1 className="crm-page-heading">{isEditing ? 'Edit Customer' : 'Add Customer'}</h1>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="crm-customer-form space-y-3">
        {submitError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{submitError}</div>
        ) : null}

        <SalesTabs
          tabs={FORM_STEPS.map((step) => ({ key: step.key, label: step.title }))}
          activeTab={activeSection}
          onChange={setActiveSection}
          errorTabs={FORM_STEPS.filter((step) => sectionErrorCount(step.key) > 0).map((step) => step.key)}
          ariaLabel="Customer information sections"
        />

        {activeSection === 'company' && <SectionCard
          title="Company Information"
        >
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Company Name" required>
              <input value={form.companyName} onChange={(event) => handleFieldChange('companyName', event.target.value)} placeholder="Company Name" aria-invalid={Boolean(fieldErrors.companyName)} className={`crm-input form-control ${fieldErrorClassName(fieldErrors.companyName)}`} />
              <FieldError message={fieldErrors.companyName} />
            </Field>
            <Field label="Nature of Business">
              <Select
                value={form.industry
                  ? { label: form.industry, value: form.industry }
                  : null}
                onChange={(option) => handleFieldChange('industry', option?.value ?? '')}
                options={form.industry && !natureOfBusinessOptions.includes(form.industry)
                  ? [{ label: form.industry, value: form.industry }, ...natureOfBusinessSelectOptions]
                  : natureOfBusinessSelectOptions}
                isSearchable
                isClearable
                menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                menuPosition="fixed"
                placeholder="Select Nature of Business..."
                className="text-sm"
                classNamePrefix="crm-select"
                styles={selectStyles as never}
                filterOption={filterByInput as never}
              />
            </Field>
            <Field label="State" required>
              <Select
                value={form.state ? { label: form.state, value: form.state } : null}
                onChange={(option) => handleFieldChange('state', option?.value ?? '')}
                options={companyStateOptions}
                isSearchable
                isClearable
                menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                menuPosition="fixed"
                placeholder="Search state"
                className="text-sm"
                classNamePrefix="crm-select"
                styles={getSelectStyles(Boolean(fieldErrors.state)) as never}
                filterOption={filterByInput as never}
              />
              <FieldError message={fieldErrors.state} />
            </Field>
            <Field label="GST Number">
              <input value={form.gstNumber} onChange={(event) => handleFieldChange('gstNumber', event.target.value)} placeholder="GST Number" className="crm-input form-control" />
            </Field>
            <Field label="Account Type">
              <Select
                value={form.accountType
                  ? { label: form.accountType, value: form.accountType }
                  : null}
                onChange={(option) => handleFieldChange('accountType', option?.value ?? '')}
                options={form.accountType && !ACCOUNT_TYPE_OPTIONS.includes(form.accountType)
                  ? [{ label: form.accountType, value: form.accountType }, ...accountTypeSelectOptions]
                  : accountTypeSelectOptions}
                isSearchable
                isClearable
                menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                menuPosition="fixed"
                placeholder="Select account type"
                className="text-sm"
                classNamePrefix="crm-select"
                styles={selectStyles as never}
                filterOption={filterByInput as never}
              />
            </Field>
          </div>
        </SectionCard>}

        {activeSection === 'billing' && <SectionCard
          title="Billing Address"
        >
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Address Line" required>
              <input value={form.billingAddressLine} onChange={(event) => handleFieldChange('billingAddressLine', event.target.value)} placeholder="Address Line" aria-invalid={Boolean(fieldErrors.billingAddressLine)} className={`crm-input form-control ${fieldErrorClassName(fieldErrors.billingAddressLine)}`} />
              <FieldError message={fieldErrors.billingAddressLine} />
            </Field>
            <Field label="Country" required>
              <Select
                value={countries.find((country) => country.name === form.billingCountry) ? { label: form.billingCountry, value: form.billingCountry } : null}
                onChange={(option) => handleCountryChange(option?.value ?? '')}
                options={countries.map((country) => ({ label: country.name, value: country.name, code: country.code, isoCode: country.isoCode }))}
                isSearchable
                isClearable
                menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                menuPosition="fixed"
                placeholder="Search country"
                className="text-sm"
                classNamePrefix="crm-select"
                styles={getSelectStyles(Boolean(fieldErrors.billingCountry)) as never}
              />
              <FieldError message={fieldErrors.billingCountry} />
            </Field>
            <Field label="State" required>
              <Select
                value={states.find((state) => state.name === form.billingState) ? { label: form.billingState, value: form.billingState } : null}
                onChange={(option) => handleStateChange(option?.value ?? '')}
                options={states.map((state) => ({ label: state.name, value: state.name, code: state.code, isoCode: state.isoCode }))}
                isSearchable
                isClearable
                menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                menuPosition="fixed"
                placeholder="Search state"
                isDisabled={!form.billingCountry}
                className="text-sm"
                classNamePrefix="crm-select"
                styles={getSelectStyles(Boolean(fieldErrors.billingState)) as never}
                filterOption={filterByInput as never}
              />
              <FieldError message={fieldErrors.billingState} />
            </Field>
            <Field label="City" required>
              <Select
                value={cities.find((city) => city.name === form.billingCity) ? { label: form.billingCity, value: form.billingCity } : null}
                onChange={(option) => handleCityChange(option?.value ?? '')}
                options={cities.map((city) => ({ label: city.name, value: city.name, code: city.code, isoCode: city.isoCode }))}
                isSearchable
                isClearable
                menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                menuPosition="fixed"
                placeholder="Search city"
                isDisabled={!form.billingState}
                className="text-sm"
                classNamePrefix="crm-select"
                styles={getSelectStyles(Boolean(fieldErrors.billingCity)) as never}
                filterOption={filterByInput as never}
              />
              <FieldError message={fieldErrors.billingCity} />
            </Field>
            <Field label="Area" required>
              <input
                value={form.billingArea}
                onChange={(event) => handleFieldChange('billingArea', event.target.value)}
                placeholder="Area"
                aria-invalid={Boolean(fieldErrors.billingArea)}
                className={`crm-input form-control ${fieldErrorClassName(fieldErrors.billingArea)}`}
              />
              <FieldError message={fieldErrors.billingArea} />
            </Field>
            <Field label="Pin Code" required>
              <input
                type="text"
                value={form.billingPinCode}
                onChange={(event) => handleFieldChange('billingPinCode', event.target.value)}
                placeholder="Pin Code"
                aria-invalid={Boolean(fieldErrors.billingPinCode)}
                className={`crm-input form-control ${fieldErrorClassName(fieldErrors.billingPinCode)}`}
              />
              <FieldError message={fieldErrors.billingPinCode} />
            </Field>
            <Field label="Contact Number" required>
              <input value={form.billingContactNumber} onChange={(event) => handleFieldChange('billingContactNumber', sanitizePhoneInput(event.target.value))} inputMode="numeric" maxLength={10} placeholder="Contact Number" aria-invalid={Boolean(fieldErrors.billingContactNumber)} className={`crm-input form-control ${fieldErrorClassName(fieldErrors.billingContactNumber)}`} />
              <FieldError message={fieldErrors.billingContactNumber} />
            </Field>
            <Field label="Email Address" required>
              <input type="email" value={form.billingEmail} onChange={(event) => handleFieldChange('billingEmail', event.target.value)} placeholder="Email" aria-invalid={Boolean(fieldErrors.billingEmail)} className={`crm-input form-control ${fieldErrorClassName(fieldErrors.billingEmail)}`} />
              <FieldError message={fieldErrors.billingEmail} />
            </Field>
          </div>
        </SectionCard>}

        {activeSection === 'contact' && <SectionCard
          title="Contact Information"
        >
          <div className="space-y-3">
            {form.contacts.map((contact, index) => (
              <div key={contact.id} className="rounded-lg border border-[#EFECE5] bg-[#F8F7F3] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-700">Contact {index + 1}</span>
                  {form.contacts.length > 1 ? (
                    <button type="button" onClick={() => removeContact(index)} className="text-sm text-[#111827]">Remove</button>
                  ) : null}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <Field label="Contact Type" required>
                    <select value={contact.contactType} onChange={(event) => handleContactChange(index, 'contactType', event.target.value)} aria-invalid={Boolean(fieldErrors[`contacts.${contact.id}.contactType`])} className={`crm-input form-select ${fieldErrorClassName(fieldErrors[`contacts.${contact.id}.contactType`])}`}>
                      <option value="">Select</option>
                      {contactTypeOptions.map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                    <FieldError message={fieldErrors[`contacts.${contact.id}.contactType`]} />
                  </Field>
                  <Field label="Name" required>
                    <input value={contact.name} onChange={(event) => handleContactChange(index, 'name', event.target.value)} placeholder="Contact Name" aria-invalid={Boolean(fieldErrors[`contacts.${contact.id}.name`])} className={`crm-input form-control ${fieldErrorClassName(fieldErrors[`contacts.${contact.id}.name`])}`} />
                    <FieldError message={fieldErrors[`contacts.${contact.id}.name`]} />
                  </Field>
                  <Field label="Email ID" required>
                    <input type="email" value={contact.email} onChange={(event) => handleContactChange(index, 'email', event.target.value)} placeholder="Email" aria-invalid={Boolean(fieldErrors[`contacts.${contact.id}.email`])} className={`crm-input form-control ${fieldErrorClassName(fieldErrors[`contacts.${contact.id}.email`])}`} />
                    <FieldError message={fieldErrors[`contacts.${contact.id}.email`]} />
                  </Field>
                  <Field label="Contact Number" required>
                    <input value={contact.phone} onChange={(event) => handleContactChange(index, 'phone', sanitizePhoneInput(event.target.value))} inputMode="numeric" maxLength={10} placeholder="Contact Number" aria-invalid={Boolean(fieldErrors[`contacts.${contact.id}.phone`])} className={`crm-input form-control ${fieldErrorClassName(fieldErrors[`contacts.${contact.id}.phone`])}`} />
                    <FieldError message={fieldErrors[`contacts.${contact.id}.phone`]} />
                  </Field>
                  <Field label="Designation">
                    <input value={contact.designation} onChange={(event) => handleContactChange(index, 'designation', event.target.value)} placeholder="Designation" className="crm-input form-control" />
                  </Field>
                </div>
              </div>
            ))}
            <button type="button" onClick={addContact} className="flex items-center gap-2 rounded-lg border border-[#111827] bg-white px-3 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F2EFE8]">
              <Plus className="h-4 w-4" />
              Add Contact
            </button>
          </div>
        </SectionCard>}

        {activeSection === 'documents' && <SectionCard
          title="Documents"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => fileInputRef.current?.click()} className="flex items-center gap-2 rounded-lg border border-[#EFECE5] bg-[#F2EFE8] px-3 py-2 text-sm font-semibold text-slate-700">
                <Upload className="h-4 w-4" />
                Upload Document
              </button>
              <input ref={fileInputRef} type="file" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={handleDocumentUpload} className="hidden crm-input" />
              <span className="text-sm text-slate-500">PDF, DOC, DOCX, JPG, JPEG, PNG</span>
            </div>
            {form.documents.length > 0 ? (
              <div className="space-y-2">
                {form.documents.map((document) => (
                  <div key={document.id} className="rounded-lg border border-[#EFECE5] bg-[#F8F7F3] px-3 py-2 text-sm text-slate-700">
                    {document.fileName} <span className="text-slate-500">({Math.round(document.size / 1024)} KB)</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </SectionCard>}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE5] pt-4">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setActiveSection(FORM_STEPS[Math.max(0, FORM_STEPS.findIndex((step) => step.key === activeSection) - 1)].key)} disabled={activeSection === FORM_STEPS[0].key} className="rounded-lg border border-[#EFECE5] bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50">
              Previous
            </button>
            {activeSection !== FORM_STEPS[FORM_STEPS.length - 1].key ? (
              <button type="button" onClick={() => setActiveSection(FORM_STEPS[Math.min(FORM_STEPS.length - 1, FORM_STEPS.findIndex((step) => step.key === activeSection) + 1)].key)} className="rounded-lg border border-[#EFECE5] bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-[#F2EFE8]">
                Next
              </button>
            ) : null}
          </div>
          <div className="flex items-center justify-end gap-3">
          <button type="button" onClick={resetForm} className="flex items-center gap-2 rounded-lg border border-[#EFECE5] bg-white px-4 py-2 text-sm font-semibold text-slate-700">
            <RefreshCcw className="h-4 w-4" />
            Reset
          </button>
          <button type="submit" disabled={isSaving} className="flex items-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1E293B] disabled:opacity-60">
            <Save className="h-4 w-4" />
            {isSaving ? 'Saving...' : isEditing ? 'Save Changes' : 'Submit'}
          </button>
          </div>
        </div>
      </form>
    </div>
  )
}

function SectionCard({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-[#EFECE5] bg-white">
      <div className="flex w-full items-center bg-[#F8F7F3] px-4 py-2.5">
        <span className="customer-form-section-title text-base font-semibold text-slate-800">{title}</span>
      </div>
      <div className="p-3">{children}</div>
    </div>
  )
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="customer-form-field block">
      <span className="mb-1 block text-sm font-medium text-slate-700">
        {label}
        {required ? <span className="ml-1 text-red-500">*</span> : null}
      </span>
      {children}
    </label>
  )
}
