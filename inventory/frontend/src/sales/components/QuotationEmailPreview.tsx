import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Loader, Paperclip } from 'lucide-react'
import type { CustomerApiRecord } from '@/sales/lib/customerApi'
import { CenterToast } from '@/sales/components/CenterToast'
import { sendQuotationEmail } from '@/sales/lib/leadApi'

interface QuotationEmailPreviewProps {
  quotationId: string
  referenceNo: string
  contactPerson?: string
  quotationEmail?: string
  customer: CustomerApiRecord | null
  pdfBlob: Blob
  onClose: () => void
}

const parseEmails = (value: string) => value.split(/[,;\s]+/).map((email) => email.trim()).filter(Boolean)
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function QuotationEmailPreview({
  quotationId,
  referenceNo,
  contactPerson,
  quotationEmail,
  customer,
  pdfBlob,
  onClose,
}: QuotationEmailPreviewProps) {
  const selectedContactEmail = customer?.contacts?.find(
    (contact) => contact.name?.trim().toLocaleLowerCase() === contactPerson?.trim().toLocaleLowerCase()
  )?.email?.trim()
  const customerEmails = useMemo(() => {
    const emails = [
      selectedContactEmail,
      customer?.email?.trim(),
      ...(customer?.contacts || []).map((contact) => contact.email?.trim()),
      quotationEmail?.trim(),
    ].filter((email): email is string => Boolean(email))
    return [...new Set(emails)]
  }, [customer, quotationEmail, selectedContactEmail])
  const [to, setTo] = useState(customerEmails[0] || '')
  const [cc, setCc] = useState('')
  const [subject, setSubject] = useState(`Quotation ${referenceNo} from Synov`)
  const [message, setMessage] = useState(
    `Dear ${contactPerson?.trim() || 'Sir/Madam'},\n\nPlease find attached quotation ${referenceNo}.\n\nBest regards,`
  )
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState('')
  const [showSuccess, setShowSuccess] = useState(false)
  const [pdfUrl, setPdfUrl] = useState('')
  const fileName = `${String(referenceNo || 'Quotation').replace(/[\\/:*?"<>|\s]+/g, '-')}.pdf`
  const emailListId = `quotation-emails-${quotationId}`

  useEffect(() => {
    const url = URL.createObjectURL(pdfBlob)
    setPdfUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [pdfBlob])

  const closeSuccessToast = useCallback(() => setShowSuccess(false), [])

  const handleSend = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    const toAddresses = parseEmails(to)
    const ccAddresses = parseEmails(cc)

    if (!toAddresses.length || toAddresses.some((email) => !emailPattern.test(email))) {
      setError('Enter a valid To email address.')
      return
    }
    if (ccAddresses.some((email) => !emailPattern.test(email))) {
      setError('Enter valid CC email addresses.')
      return
    }
    if (toAddresses.length + ccAddresses.length > 10) {
      setError('A maximum of 10 recipients is allowed.')
      return
    }
    if (!subject.trim()) {
      setError('Enter an email subject.')
      return
    }
    if (pdfBlob.size > 10 * 1024 * 1024) {
      setError('The PDF exceeds the 10 MB attachment limit.')
      return
    }

    const formData = new FormData()
    formData.append('pdf', pdfBlob, fileName)
    formData.append('to', toAddresses.join(','))
    formData.append('cc', ccAddresses.join(','))
    formData.append('subject', subject.trim())
    formData.append('message', message)

    setIsSending(true)
    try {
      const response = await sendQuotationEmail(quotationId, formData)
      if (!response.success) {
        setError(response.message || 'Failed to send quotation email.')
        return
      }
      setShowSuccess(true)
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Failed to send quotation email.')
    } finally {
      setIsSending(false)
    }
  }

  const handleOpenInOutlook = () => {
    const toAddresses = parseEmails(to)
    const ccAddresses = parseEmails(cc)
    if (!toAddresses.length || toAddresses.some((email) => !emailPattern.test(email))) {
      setError('Enter a valid To email address before opening Outlook.')
      return
    }

    const downloadUrl = URL.createObjectURL(pdfBlob)
    const downloadLink = document.createElement('a')
    downloadLink.href = downloadUrl
    downloadLink.download = fileName
    document.body.appendChild(downloadLink)
    downloadLink.click()
    downloadLink.remove()
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000)

    const recipients = toAddresses.map(encodeURIComponent).join(',')
    const ccQuery = ccAddresses.length ? `&cc=${encodeURIComponent(ccAddresses.join(','))}` : ''
    window.location.href = `mailto:${recipients}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}${ccQuery}`
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-0 print:hidden sm:p-4" role="dialog" aria-modal="true" aria-label="Quotation PDF preview and email">
      <div className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:rounded-xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-slate-900">Quotation PDF Preview</h2>
            <p className="truncate text-xs text-slate-500">{fileName}</p>
          </div>
          <button type="button" onClick={onClose} className="inline-flex shrink-0 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <ArrowLeft className="h-4 w-4" /> Back to quotation
          </button>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-100">
          <div className="h-[55vh] min-h-[360px] border-b border-slate-200 bg-[#323639]">
            {pdfUrl ? <iframe title="Quotation PDF preview" src={pdfUrl} className="h-full w-full border-0" /> : null}
          </div>

          <form onSubmit={handleSend} className="mx-auto w-full max-w-5xl space-y-4 bg-white p-4 sm:p-6">
            <h3 className="text-base font-semibold text-slate-900">Email quotation</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-medium text-slate-700">
                To
                <input
                  type="text"
                  list={emailListId}
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                  placeholder="customer@example.com"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-normal text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  required
                />
                <datalist id={emailListId}>
                  {customerEmails.map((email) => <option key={email} value={email} />)}
                </datalist>
                {!customerEmails.length && <span className="block text-xs font-normal text-amber-700">No email found for this customer</span>}
              </label>
              <label className="space-y-1 text-sm font-medium text-slate-700">
                CC (optional)
                <input
                  type="text"
                  value={cc}
                  onChange={(event) => setCc(event.target.value)}
                  placeholder="cc@example.com"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-normal text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </label>
            </div>

            <label className="block space-y-1 text-sm font-medium text-slate-700">
              Subject
              <input
                type="text"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 font-normal text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                required
              />
            </label>

            <label className="block space-y-1 text-sm font-medium text-slate-700">
              Message
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                rows={5}
                className="w-full resize-y rounded-md border border-slate-300 px-3 py-2 font-normal text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700">
                <Paperclip className="h-4 w-4" /> {fileName}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={handleOpenInOutlook} className="text-sm font-medium text-blue-700 underline underline-offset-2 hover:text-blue-900">
                  Open in Outlook
                </button>
                <button type="submit" disabled={isSending} className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
                  {isSending && <Loader className="h-4 w-4 animate-spin" />}
                  {isSending ? 'Sending...' : 'Send'}
                </button>
              </div>
            </div>
            <p className="text-xs text-slate-500">Attach the downloaded PDF in Outlook</p>
            {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
          </form>
        </div>
      </div>
      {showSuccess && <CenterToast message="Email sent successfully" onClose={closeSuccessToast} />}
    </div>
  )
}
