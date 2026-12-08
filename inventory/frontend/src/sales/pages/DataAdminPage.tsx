'use client'

import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Download, FileSpreadsheet, Upload, Users } from 'lucide-react'
import { importContacts } from '@/sales/lib/contactApi'
import { importCustomers } from '@/sales/lib/customerApi'

export default function DataAdminPage() {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const customerFileInputRef = useRef<HTMLInputElement | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [customerFile, setCustomerFile] = useState<File | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [customerError, setCustomerError] = useState('')
  const [isUploading, setIsUploading] = useState(false)
  const [isUploadingCustomers, setIsUploadingCustomers] = useState(false)

  const handleUpload = async () => {
    if (!file) {
      setError('Please choose an Excel file.')
      return
    }

    setIsUploading(true)
    setMessage('')
    setError('')
    try {
      const result = await importContacts(file)
      setMessage(result.batchNumber ? `Successfully imported ${result.imported || 0} contacts into Batch ${result.batchNumber}.` : result.message)
      setFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to import contacts.')
    } finally {
      setIsUploading(false)
    }
  }

  const downloadSample = () => {
    const sample = 'Contact Name,Designation,Phone Number,Email\nExample Contact,Manager,9876543210,example@example.com\n'
    const url = URL.createObjectURL(new Blob([sample], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'contacts-sample.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleCustomerUpload = async () => {
    if (!customerFile) {
      setCustomerError('Please choose an Excel or CSV file.')
      return
    }

    setIsUploadingCustomers(true)
    setCustomerError('')
    try {
      const result = await importCustomers(customerFile)
      setCustomerFile(null)
      if (customerFileInputRef.current) customerFileInputRef.current.value = ''
      navigate('/sales/customers', {
        state: {
          customerUploadSummary: {
            imported: result.imported,
            failed: result.failed,
            errors: result.errors,
          },
        },
      })
    } catch (uploadError) {
      setCustomerError(uploadError instanceof Error ? uploadError.message : 'Unable to import customers.')
    } finally {
      setIsUploadingCustomers(false)
    }
  }

  const downloadCustomerSample = () => {
    const sample = [
      'Company Name,State,GST Number,PAN Number,Website,Industry,Billing Address Line,Billing Area,Billing Country,Billing State,Billing City,Billing Pin Code,Billing Contact Number,Billing Email,Contact Type,Contact Name,Contact Email,Contact Phone,Contact Designation,Account Type,Status,Notes',
      'Example Company,Maharashtra,27ABCDE1234F1Z5,ABCDE1234F,https://example.com,IT,123 Market Road,Central,India,Maharashtra,Mumbai,400001,9876543210,billing@example.com,Accounts,Alex Morgan,alex@example.com,9876543211,Manager,Corporate,Active,Sample customer',
      '',
    ].join('\n')
    const url = URL.createObjectURL(new Blob([sample], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'customers-sample.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const saveExcelFile = () => {
    if (!file) {
      setError('Please choose an Excel file first.')
      return
    }

    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="data-admin-page space-y-4">
      <div>
        <h1 className="crm-page-heading">Data Admin</h1>
      </div>

      <div className="space-y-3">
        <section className="w-full rounded-xl border border-violet-100 bg-white p-4 shadow-sm sm:p-5">
          <header className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
              <Users className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-semibold text-slate-900">Upload Contacts Detail</h2>
          </header>

          {message ? <div className="mb-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">{message}</div> : null}
          {error ? <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div> : null}

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="min-w-0 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 sm:p-4">
              <div className="mb-3 flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-violet-100 text-violet-700"><Upload className="h-4 w-4" /></span>
                <h3 className="text-sm font-semibold text-slate-800">Upload</h3>
              </div>
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={(event) => setFile(event.target.files?.[0] || null)} className="w-full min-w-0 flex-1 text-xs text-slate-600 file:mr-2 file:rounded-md file:border file:border-slate-200 file:bg-white file:px-3 file:py-1.5 file:font-medium file:text-slate-700 file:transition-colors hover:file:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300" />
                <button type="button" onClick={() => void handleUpload()} disabled={isUploading} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60" aria-label={isUploading ? 'Uploading' : 'Upload'} title={isUploading ? 'Uploading' : 'Upload'}>
                  <Upload className="h-4 w-4" />
                  {isUploading ? 'Uploading...' : 'Upload'}
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">*Excel or CSV format accepted</p>
            </div>

            <div className="min-w-0 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 sm:p-4">
              <div className="mb-3 flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-violet-100 text-violet-700"><Download className="h-4 w-4" /></span>
                <h3 className="text-sm font-semibold text-slate-800">Download</h3>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={downloadSample} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm font-medium text-violet-700 shadow-sm transition-colors hover:border-violet-300 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300" aria-label="Download sample file" title="Download sample file">
                  <FileSpreadsheet className="h-4 w-4" />
                  Download Sample File (.csv)
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">*Upload Maximum 500 Row</p>
            </div>
          </div>
        </section>

        <section className="w-full rounded-xl border border-violet-100 bg-white p-4 shadow-sm sm:p-5">
          <header className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
              <Building2 className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-semibold text-slate-900">Upload Customers Detail</h2>
          </header>

          {customerError ? <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{customerError}</div> : null}

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="min-w-0 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 sm:p-4">
              <div className="mb-3 flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-violet-100 text-violet-700"><Upload className="h-4 w-4" /></span>
                <h3 className="text-sm font-semibold text-slate-800">Upload</h3>
              </div>
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                <input ref={customerFileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={(event) => setCustomerFile(event.target.files?.[0] || null)} className="w-full min-w-0 flex-1 text-xs text-slate-600 file:mr-2 file:rounded-md file:border file:border-slate-200 file:bg-white file:px-3 file:py-1.5 file:font-medium file:text-slate-700 file:transition-colors hover:file:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300" />
                <button type="button" onClick={() => void handleCustomerUpload()} disabled={isUploadingCustomers} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60" aria-label={isUploadingCustomers ? 'Uploading customers' : 'Upload customers'} title={isUploadingCustomers ? 'Uploading customers' : 'Upload customers'}>
                  <Upload className="h-4 w-4" />
                  {isUploadingCustomers ? 'Uploading...' : 'Upload'}
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">*Excel or CSV format accepted</p>
            </div>

            <div className="min-w-0 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 sm:p-4">
              <div className="mb-3 flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-violet-100 text-violet-700"><Download className="h-4 w-4" /></span>
                <h3 className="text-sm font-semibold text-slate-800">Download</h3>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={downloadCustomerSample} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm font-medium text-violet-700 shadow-sm transition-colors hover:border-violet-300 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300" aria-label="Download customer sample file" title="Download customer sample file">
                  <FileSpreadsheet className="h-4 w-4" />
                  Download Sample File (.csv)
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">*Upload Maximum 500 Row</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
