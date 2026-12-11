'use client'

import PageTitle from '@/components/PageTitle'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Upload } from 'lucide-react'
import { importContacts } from '@/lib/contactApi'
import { importCustomers } from '@/lib/customerApi'

export default function DataAdminPage() {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const customerFileInputRef = useRef<HTMLInputElement | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [customerFile, setCustomerFile] = useState<File | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [customerMessage, setCustomerMessage] = useState('')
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
    setCustomerMessage('')
    setCustomerError('')
    try {
      const result = await importCustomers(customerFile)
      setCustomerMessage(result.message)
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
      'Example Company,Maharashtra,27ABCDE1234F1Z5,ABCDE1234F,https://example.com,Technology,123 Market Road,Central,India,Maharashtra,Mumbai,400001,9876543210,billing@example.com,Accounts,Alex Morgan,alex@example.com,9876543211,Manager,Business,Active,Sample customer',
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
    <div className="space-y-6">
      <div>
        <PageTitle>Data admin</PageTitle>
      </div>

      <section className="w-full rounded-lg border border-[#EFECE5] bg-white p-8 font-['Times_New_Roman',Times,serif]">
        <h2 className="mb-8 text-xl font-semibold text-[#111827]">Upload contacts detail</h2>

        {message ? <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">{message}</div> : null}
        {error ? <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

        <div className="grid gap-8 md:grid-cols-2 md:gap-16">
          <div className="min-w-0">
            <h3 className="mb-4 text-lg font-semibold text-green-700">Upload</h3>
            <div className="flex flex-wrap items-center gap-3">
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={(event) => setFile(event.target.files?.[0] || null)} className="w-auto text-sm text-gray-700 file:mr-2 file:rounded file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:text-gray-700" />
              <button type="button" onClick={() => void handleUpload()} disabled={isUploading} className="inline-flex shrink-0 items-center justify-center rounded bg-[#111827] p-2.5 text-white hover:bg-[#1E293B] disabled:opacity-60" aria-label={isUploading ? 'Uploading' : 'Upload'} title={isUploading ? 'Uploading' : 'Upload'}>
                <Upload className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm text-red-600">*Excel or CSV format accepted</p>
          </div>

          <div className="min-w-0">
            <h3 className="mb-4 text-lg font-semibold text-green-700">Download</h3>
            <div className="flex flex-wrap items-center gap-4">
              <span className="text-sm text-gray-700">Download Sample File (.csv)</span>
              <button type="button" onClick={downloadSample} className="inline-flex shrink-0 items-center justify-center rounded bg-[#6D28D9] p-2.5 text-white" aria-label="Download sample file" title="Download sample file">
                <Download className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm text-red-600">*Upload Maximum 500 Row</p>
          </div>
        </div>
      </section>

      <section className="w-full rounded-lg border border-[#EFECE5] bg-white p-8 font-['Times_New_Roman',Times,serif]">
        <h2 className="mb-8 text-xl font-semibold text-[#111827]">Upload customers detail</h2>

        {customerMessage ? <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">{customerMessage}</div> : null}
        {customerError ? <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{customerError}</div> : null}

        <div className="grid gap-8 md:grid-cols-2 md:gap-16">
          <div className="min-w-0">
            <h3 className="mb-4 text-lg font-semibold text-green-700">Upload</h3>
            <div className="flex flex-wrap items-center gap-3">
              <input ref={customerFileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={(event) => setCustomerFile(event.target.files?.[0] || null)} className="w-auto text-sm text-gray-700 file:mr-2 file:rounded file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:text-gray-700" />
              <button type="button" onClick={() => void handleCustomerUpload()} disabled={isUploadingCustomers} className="inline-flex shrink-0 items-center justify-center rounded bg-[#111827] p-2.5 text-white hover:bg-[#1E293B] disabled:opacity-60" aria-label={isUploadingCustomers ? 'Uploading customers' : 'Upload customers'} title={isUploadingCustomers ? 'Uploading customers' : 'Upload customers'}>
                <Upload className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm text-red-600">*Excel or CSV format accepted</p>
          </div>

          <div className="min-w-0">
            <h3 className="mb-4 text-lg font-semibold text-green-700">Download</h3>
            <div className="flex flex-wrap items-center gap-4">
              <span className="text-sm text-gray-700">Download Sample File (.csv)</span>
              <button type="button" onClick={downloadCustomerSample} className="inline-flex shrink-0 items-center justify-center rounded bg-[#6D28D9] p-2.5 text-white" aria-label="Download customer sample file" title="Download customer sample file">
                <Download className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm text-red-600">*Upload Maximum 500 Row</p>
          </div>
        </div>
      </section>
    </div>
  )
}
