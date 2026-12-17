"use client"

import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Download, Edit2, Loader, Mail, Printer } from 'lucide-react'
import html2pdf from 'html2pdf.js'
import { fetchLeadById, type LeadRecord } from '@/lib/leadApi'
import { fetchCompanyProfiles, type CompanyProfileRecord } from '@/lib/companyProfileApi'
import { fetchCustomers, type CustomerApiRecord } from '@/lib/customerApi'
import { fetchEmployees, type EmployeeRecord } from '@/lib/employeeApi'
import { getStoredAuth } from '@/lib/auth'
import { Toast } from '@/components/toast'

const safeNumber = (value: unknown): number => {
  if (value === null || value === undefined || value === '') return 0
  const parsed = Number(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

const parseTaxPercent = (value: unknown): number => {
  if (value === null || value === undefined || value === '') return 0
  const match = String(value).match(/(\d+(?:\.\d+)?)/)
  if (!match) return 0
  return safeNumber(match[1])
}

const formatAmount = (value: unknown): string => {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeNumber(value))
}

const formatDate = (date?: string | null): string => {
  if (!date) return '-'
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(date))
  } catch {
    return '-'
  }
}

const uniqueTextLines = (values: Array<string | null | undefined>): string[] => {
  const seen = new Set<string>()
  return values
    .map((value) => value?.trim() || '')
    .filter((value) => {
      const key = value.toLocaleLowerCase().replace(/\s+/g, ' ')
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

const resolveImageUrl = (filePath?: string) => {
  if (!filePath) return ''
  if (/^https?:\/\//i.test(filePath)) return filePath
  const base = (import.meta.env.VITE_API_URL || 'http://localhost:5001/api').replace(/\/api$/, '')
  return `${base}${filePath}`
}

const convertBelow100 = (value: number): string => {
  const ones = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

  if (value < 20) return ones[value]

  const tensDigit = Math.floor(value / 10)
  const onesDigit = value % 10
  return onesDigit === 0 ? tens[tensDigit] : `${tens[tensDigit]} ${ones[onesDigit]}`
}

const convertBelow1000 = (value: number): string => {
  if (value < 100) return convertBelow100(value)

  const hundreds = Math.floor(value / 100)
  const remainder = value % 100
  const hundredsText = `${convertBelow100(hundreds)} Hundred`

  if (remainder === 0) return hundredsText
  if (remainder < 100) return `${hundredsText} and ${convertBelow100(remainder)}`
  return `${hundredsText} ${convertBelow100(remainder)}`
}

const numberToIndianWords = (value: number): string => {
  if (!Number.isFinite(value)) return 'Zero'

  const absoluteValue = Math.round(Math.abs(value))
  if (absoluteValue === 0) return 'Zero'

  const crore = Math.floor(absoluteValue / 10000000)
  const lakh = Math.floor((absoluteValue % 10000000) / 100000)
  const thousand = Math.floor((absoluteValue % 100000) / 1000)
  const remainder = absoluteValue % 1000

  const parts: string[] = []

  if (crore > 0) parts.push(`${convertBelow1000(crore)} Crore`)
  if (lakh > 0) parts.push(`${convertBelow1000(lakh)} Lakh`)
  if (thousand > 0) parts.push(`${convertBelow1000(thousand)} Thousand`)
  if (remainder > 0) parts.push(convertBelow1000(remainder))

  return parts.join(' ')
}

type QuotationFullPageProps = {
  quotation: LeadRecord
  companyProfile: CompanyProfileRecord | null
  customer: CustomerApiRecord | null
  products: NonNullable<LeadRecord['products']>
  referenceNo: string
  subject: string
  subtotalTotal: number
  totalCGST: number
  totalSGST: number
  grandTotal: number
  termsList: Array<{ label?: string; value: string }>
  customerAddressLines: string[]
  registeredAddressLines: string[]
  salespersonName: string
  salespersonPhone: string
  companyLogoUrl: string
  partnerLogoUrl: string
}

function QuotationFullPage({
  quotation,
  companyProfile,
  customer,
  products,
  referenceNo,
  subject,
  subtotalTotal,
  totalCGST,
  totalSGST,
  grandTotal,
  termsList,
  customerAddressLines,
  registeredAddressLines,
  salespersonName,
  salespersonPhone,
  companyLogoUrl,
  partnerLogoUrl,
}: QuotationFullPageProps) {
  const formatRowTotal = (value: unknown) => formatAmount(value)

  return (
    <div className="quotation-full-page">
      <style>{`
        .quotation-full-page {
          width: 100%;
          min-height: 100%;
          box-sizing: border-box;
          padding: 25px;
          background: #ffffff;
          color: #000000;
          font-family: Arial, Helvetica, sans-serif;
          font-size: 13px;
          line-height: 1.45;
        }
        .quotation-full-page * {
          box-sizing: border-box;
        }
        .quotation-full-page .full-page-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 24px;
        }
        .quotation-full-page .full-page-meta {
          font-size: 11px;
          font-weight: bold;
          line-height: 1.5;
        }
        .quotation-full-page .full-page-company-logo {
          display: block;
          max-width: 240px;
          max-height: 72px;
          width: auto;
          height: auto;
          object-fit: contain;
        }
        .quotation-full-page .full-page-title {
          margin: 18px 0;
          color: #000000;
          font-size: 20px;
          font-weight: bold;
          line-height: 1.3;
          text-align: center;
        }
        .quotation-full-page .full-page-recipient {
          margin-bottom: 20px;
        }
        .quotation-full-page .full-page-subject {
          margin-bottom: 14px;
          font-weight: normal;
        }
        .quotation-full-page .full-page-intro {
          margin-bottom: 18px;
        }
        .quotation-full-page .full-page-table-wrap {
          width: 100%;
          overflow-x: auto;
        }
        .quotation-full-page table {
          width: 100%;
          table-layout: fixed;
          border-collapse: collapse;
          color: #000000;
        }
        .quotation-full-page th,
        .quotation-full-page td {
          border: 1px solid #000000;
          padding: 7px 4px;
          text-align: center;
          vertical-align: top;
          overflow-wrap: anywhere;
          word-break: break-word;
          white-space: normal;
        }
        .quotation-full-page tbody td:nth-child(2),
        .quotation-full-page tbody td:nth-child(3) {
          text-align: left;
        }
        .quotation-full-page thead th {
          background: #ffffff;
          color: #000000;
          font-weight: bold;
          vertical-align: middle;
        }
        .quotation-full-page tbody tr:not(.full-page-grand-total) td {
          background: #f7f7f7;
          color: #666666;
        }
        .quotation-full-page .full-page-tax-line {
          display: block;
        }
        .quotation-full-page .full-page-grand-total td {
          background: #ffffff;
          color: #000000;
          font-weight: bold;
          vertical-align: middle;
        }
        .quotation-full-page .full-page-grand-total td:nth-child(4) {
          text-align: right;
        }
        .quotation-full-page .full-page-grand-total td:nth-child(n + 5) {
          text-align: right;
        }
        .quotation-full-page .full-page-terms {
          margin-top: 20px;
        }
        .quotation-full-page .full-page-terms-heading {
          font-weight: bold;
        }
        .quotation-full-page .full-page-closing {
          margin-top: 20px;
        }
        .quotation-full-page .full-page-closing p {
          margin: 0;
        }
        .quotation-full-page .full-page-closing p + p {
          margin-top: 18px;
        }
        .quotation-full-page .full-page-signoff {
          margin-top: 18px;
        }
        .quotation-full-page .full-page-footer {
          margin-top: 22px;
          text-align: left;
          font-size: 11px;
        }
        .quotation-full-page .full-page-partner-logo {
          display: block;
          max-width: 100%;
          width: auto;
          height: auto;
          margin: 0 0 8px;
        }
        .quotation-full-page .full-page-footer-rule {
          width: 100%;
          margin: 8px 0;
          border-top: 1px solid #000000;
        }
        @media (max-width: 720px) {
          .quotation-full-page {
            padding: 18px;
          }
          .quotation-full-page .full-page-table-wrap {
            overflow-x: auto;
          }
          .quotation-full-page table {
            min-width: 820px;
          }
        }
      `}</style>

      <div className="full-page-header">
        <div className="full-page-meta">
          <div>Date: {formatDate(quotation.createdDate)}</div>
          <div>Ref No: {referenceNo}</div>
          <div>GSTIN/UIN: {companyProfile?.gstNo || '—'}</div>
        </div>
        {companyLogoUrl ? (
          <img
            className="full-page-company-logo"
            src={companyLogoUrl}
            alt={companyProfile?.companyName || 'Company logo'}
          />
        ) : null}
      </div>

      <h1 className="full-page-title">Quotation</h1>

      <div className="full-page-recipient">
        <div>To,</div>
        <div>{quotation.contactPerson || customer?.customerName || '—'}</div>
        <div>{quotation.companyName || customer?.companyName || '—'}</div>
        {customerAddressLines.map((addressLine, index) => (
          <div key={`customer-address-${index}`}>{addressLine}</div>
        ))}
      </div>

      <div className="full-page-subject">Subject: {subject === '—' ? 'Quote for Accessories' : subject}</div>

      <div className="full-page-intro">
        <div>Dear Sir/Madam,</div>
        <div>We are pleased to send our best quote for the following products enquired.</div>
      </div>

      <div className="full-page-table-wrap">
        <table>
          <colgroup>
            <col style={{ width: '4.5%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '23.5%' }} />
            <col style={{ width: '6%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '8.5%' }} />
            <col style={{ width: '8.5%' }} />
            <col style={{ width: '13%' }} />
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2}>Sl. No.</th>
              <th rowSpan={2}>Product</th>
              <th rowSpan={2}>Description</th>
              <th rowSpan={2}>Qty</th>
              <th rowSpan={2}>Unit Price(INR)</th>
              <th rowSpan={2}>Sub Total(INR)</th>
              <th colSpan={2}>GST</th>
              <th rowSpan={2}>Total Price(INR)</th>
            </tr>
            <tr>
              <th>CGST</th>
              <th>SGST</th>
            </tr>
          </thead>
          <tbody>
            {products.length > 0 ? products.map((product, index) => {
              const subtotal = safeNumber(product.quantity) * safeNumber(product.unitPrice)
              const taxPercent = parseTaxPercent(product.tax)
              const cgst = (subtotal * (taxPercent / 2)) / 100
              const sgst = (subtotal * (taxPercent / 2)) / 100
              const total = subtotal + cgst + sgst

              return (
                <tr key={`${product.productName || 'product'}-${index}`}>
                  <td>{index + 1}</td>
                  <td>{product.productName || '—'}</td>
                  <td>{product.productDescription || '—'}</td>
                  <td>{safeNumber(product.quantity)}</td>
                  <td>{formatRowTotal(product.unitPrice)}</td>
                  <td>{formatRowTotal(subtotal)}</td>
                  <td>
                    <span className="full-page-tax-line">CGST {taxPercent / 2}%</span>
                    <span className="full-page-tax-line">-----------</span>
                    <span className="full-page-tax-line">{formatRowTotal(cgst)}</span>
                  </td>
                  <td>
                    <span className="full-page-tax-line">SGST {taxPercent / 2}%</span>
                    <span className="full-page-tax-line">-----------</span>
                    <span className="full-page-tax-line">{formatRowTotal(sgst)}</span>
                  </td>
                  <td>{formatRowTotal(total)}</td>
                </tr>
              )
            }) : (
              <tr><td colSpan={9}>No products added.</td></tr>
            )}
            <tr className="full-page-grand-total">
              <td></td>
              <td></td>
              <td></td>
              <td colSpan={2}>Grand Total</td>
              <td>{formatRowTotal(subtotalTotal)}</td>
              <td colSpan={2}>{formatRowTotal(totalCGST + totalSGST)}</td>
              <td>{formatRowTotal(grandTotal)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="full-page-terms">
        <div className="full-page-terms-heading">Terms &amp; Conditions:</div>
        {termsList.map((term, index) => (
          <div key={`term-${index}`}>
            {index + 1}. {term.label ? `${term.label}: ` : ''}{term.value}
          </div>
        ))}
      </div>

      <div className="full-page-closing">
        <p>Please do not hesitate to contact me in case of any clarifications.</p>
        <p>Thank you for giving us opportunity to serve you. Looking forward to your valuable order.</p>
        <div className="full-page-signoff">
          <div>From {companyProfile?.companyName || 'Synov IT Services Pvt Ltd'}</div>
          <div>{salespersonName}</div>
          <div>Phone: {salespersonPhone}</div>
        </div>
      </div>

      <div className="full-page-footer">
        {partnerLogoUrl ? (
          <img className="full-page-partner-logo" src={partnerLogoUrl} alt="Company partner logos" />
        ) : null}
        <div className="full-page-footer-rule" />
        {registeredAddressLines.map((addressLine, index) => (
          <div key={`company-address-${index}`}>{addressLine}</div>
        ))}
        <div>
          {[
            companyProfile?.companyContactNo ? `Ph: ${companyProfile.companyContactNo}` : '',
            companyProfile?.email ? `Email: ${companyProfile.email}` : '',
            companyProfile?.website ? `URL: ${companyProfile.website}` : '',
          ].filter(Boolean).join(', ')}
        </div>
      </div>

    </div>
  )
}

export default function QuotationViewPage() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const isPdfTab = new URLSearchParams(window.location.search).get('openPdf') === '1'
  const [quotation, setQuotation] = useState<LeadRecord | null>(null)
  const [companyProfile, setCompanyProfile] = useState<CompanyProfileRecord | null>(null)
  const [customer, setCustomer] = useState<CustomerApiRecord | null>(null)
  const [salesperson, setSalesperson] = useState<EmployeeRecord | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [returnType, setReturnType] = useState<'rent' | 'sold'>('rent')
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [isSendingEmail, setIsSendingEmail] = useState(false)
  const [isGeneratingBrowserPdf, setIsGeneratingBrowserPdf] = useState(isPdfTab)
  const printRef = useRef<HTMLDivElement | null>(null)
  const hasStartedPdfTab = useRef(false)

  useEffect(() => {
    const loadData = async () => {
      if (!id) {
        setError('Quotation ID not found')
        setIsLoading(false)
        return
      }

      try {
        setIsLoading(true)
        setError(null)

        const quotationData = await fetchLeadById(id, { fresh: true })
        if (!quotationData) {
          setError('Quotation not found')
          setIsLoading(false)
          return
        }

        setQuotation(quotationData)
        setReturnType(quotationData.quotationType === 'sold' ? 'sold' : 'rent')

        const profileResponse = await fetchCompanyProfiles({ limit: 1 })
        if (profileResponse.data && profileResponse.data.length > 0) {
          setCompanyProfile(profileResponse.data[0])
        }

        if (quotationData.createdBy?.trim()) {
          try {
            const employeeResponse = await fetchEmployees({ search: quotationData.createdBy, limit: 20 })
            const creatorName = quotationData.createdBy.trim().toLocaleLowerCase()
            const creator = employeeResponse.data?.find((employee: EmployeeRecord) => (
              [employee.fullName, employee.employeeName]
                .some((name) => name?.trim().toLocaleLowerCase() === creatorName)
            ))
            setSalesperson(creator || null)
          } catch (employeeErr) {
            console.warn('Failed to fetch quotation creator details:', employeeErr)
          }
        }

        // Fetch customer data by company name
        if (quotationData.companyName) {
          try {
            const customerResponse = await fetchCustomers({ search: quotationData.companyName, limit: 1 })
            if (customerResponse.data && customerResponse.data.length > 0) {
              setCustomer(customerResponse.data[0])
            }
          } catch (customerErr) {
            // If customer fetch fails, continue without customer data
            console.warn('Failed to fetch customer data:', customerErr)
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load quotation')
      } finally {
        setIsLoading(false)
      }
    }

    void loadData()
  }, [id])

  useEffect(() => {
    if (!isPdfTab || isLoading || !quotation || !printRef.current || hasStartedPdfTab.current) return

    hasStartedPdfTab.current = true
    const quotationElement = printRef.current
    const openGeneratedPdf = async () => {
      try {
        const pdfUrl = await new Promise<string>((resolve, reject) => {
          html2pdf()
            .set({
              margin: [10, 10, 10, 10],
              pagebreak: {
                mode: ['css', 'legacy'],
                avoid: ['.quotation-footer-block', '.quotation-terms', '.quotation-closing', '.quotation-grand-total', '.q-table tr'],
              },
              image: { type: 'jpeg', quality: 0.98 },
              html2canvas: {
                scale: 2,
                useCORS: true,
                scrollX: 0,
                scrollY: 0,
                backgroundColor: '#ffffff',
              },
              jsPDF: {
                unit: 'mm',
                format: 'a4',
                orientation: 'portrait',
              },
            })
            .from(quotationElement)
            .toPdf()
            .get('pdf')
            .then((pdf: any) => resolve(URL.createObjectURL(pdf.output('blob'))))
            .catch(reject)
        })

        window.location.replace(pdfUrl)
      } catch (pdfError) {
        setIsGeneratingBrowserPdf(false)
        setError(pdfError instanceof Error ? pdfError.message : 'Unable to generate quotation PDF.')
        hasStartedPdfTab.current = false
      }
    }

    void openGeneratedPdf()
  }, [isLoading, isPdfTab, quotation])

  if (isLoading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center py-12">
        <div className="flex flex-col items-center gap-3">
          <Loader className="h-7 w-7 animate-spin text-[#2563EB]" />
          <p className="text-sm text-slate-600">Loading quotation...</p>
        </div>
      </div>
    )
  }

  if (error || !quotation) {
    return (
      <div className="space-y-6">
        <button
          onClick={() => navigate(`/sales/quotations/${returnType}`)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" /> Back to {returnType === 'sold' ? 'Sold' : 'Rent'} Quotations
        </button>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error || 'Quotation not found'}
        </div>
      </div>
    )
  }

  const products = quotation.products || []
  const referenceNo = quotation.quotationId || '—'
  const subject = quotation.quotationDetails?.subject || '—'
  const location = quotation.quotationDetails?.delivery || companyProfile?.city || ''

  const handleBack = () => {
    navigate(`/sales/quotations/${returnType}`)
  }

  const handlePrint = () => {
    window.print()
  }

  const handleDownloadPdf = async () => {
    if (!printRef.current) return

    const generatedFileName = `quotation-${referenceNo || 'document'}.pdf`

    await html2pdf()
      .set({
        margin: [10, 10, 10, 10],
        pagebreak: {
          mode: ['css', 'legacy'],
          avoid: ['.quotation-footer-block', '.quotation-terms', '.quotation-closing', '.quotation-grand-total', '.q-table tr'],
        },
        filename: generatedFileName,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          scrollX: 0,
          scrollY: 0,
          backgroundColor: '#ffffff',
        },
        jsPDF: {
          unit: 'mm',
          format: 'a4',
          orientation: 'portrait',
        },
      })
      .from(printRef.current)
      .save()
  }

  const handleViewAndSendPdf = async () => {
    if (!printRef.current || !id) {
      setToast('Unable to generate PDF. Please try again.')
      return
    }

    const senderEmail = getStoredAuth()?.user?.email?.trim()
    if (!senderEmail) {
      setToast('Your signed-in account does not have an email address. Please update your CRM profile and try again.')
      return
    }

    const matchingContact = customer?.contacts?.find(
      (contact) => contact.name?.trim().toLowerCase() === quotation.contactPerson?.trim().toLowerCase()
    )
    const recipientEmail = quotation.email?.trim() || matchingContact?.email?.trim() || customer?.email?.trim()
    if (!recipientEmail) {
      setToast('The customer recipient email is missing. Add an email to the quotation customer before composing the message.')
      return
    }

    setIsSendingEmail(true)
    try {
      const pdfBlob = await new Promise<Blob>((resolve, reject) => {
        html2pdf()
          .set({
            margin: [10, 10, 10, 10],
            pagebreak: {
              mode: ['css', 'legacy'],
              avoid: ['.quotation-footer-block', '.quotation-terms', '.quotation-closing', '.quotation-grand-total', '.q-table tr'],
            },
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: {
              scale: 2,
              useCORS: true,
              scrollX: 0,
              scrollY: 0,
              backgroundColor: '#ffffff',
            },
            jsPDF: {
              unit: 'mm',
              format: 'a4',
              orientation: 'portrait',
            },
          })
          .from(printRef.current!)
          .toPdf()
          .get('pdf')
          .then((pdf: any) => {
            resolve(pdf.output('blob'))
          })
          .catch((err: any) => {
            reject(err)
          })
      })

      const fileName = `quotation-${referenceNo || 'document'}.pdf`
      const pdfUrl = URL.createObjectURL(pdfBlob)
      const downloadLink = document.createElement('a')
      downloadLink.href = pdfUrl
      downloadLink.download = fileName
      document.body.appendChild(downloadLink)
      downloadLink.click()
      downloadLink.remove()
      window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 60_000)

      const subjectLine = `Quotation ${referenceNo}${subject !== '—' ? ` - ${subject}` : ''}`
      const body = [
        `Dear ${quotation.contactPerson || 'Sir/Madam'},`,
        '',
        `Please find attached quotation ${referenceNo} for ${quotation.companyName || 'your company'}.`,
        '',
        'Best regards,',
      ].join('\n')
      window.location.href = `mailto:${encodeURIComponent(recipientEmail)}?subject=${encodeURIComponent(subjectLine)}&body=${encodeURIComponent(body)}`
      setToast(`Email draft opened for ${recipientEmail}. Attach the downloaded PDF and select ${senderEmail} as the sending account.`)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to generate the quotation PDF.'
      setToast(errorMessage)
      console.error('Quotation PDF composition error:', err)
    } finally {
      setIsSendingEmail(false)
    }
  }

  const handleEdit = () => {
    navigate(`/sales/quotations/edit/${id}`)
  }

  const getProductSubtotal = (product: { quantity?: string | number; unitPrice?: string | number }) => {
    return safeNumber(product.quantity) * safeNumber(product.unitPrice)
  }

  const getProductTaxAmount = (product: { quantity?: string | number; unitPrice?: string | number; tax?: string | number }) => {
    const subtotal = getProductSubtotal(product)
    const taxPercent = parseTaxPercent(product.tax)
    return (subtotal * taxPercent) / 100
  }

  const getTaxBreakdown = (taxValue?: string | number) => {
    const taxPercent = parseTaxPercent(taxValue)
    const cgstRate = taxPercent / 2
    return {
      leftLabel: `CGST`,
      leftRate: cgstRate,
      rightLabel: `SGST`,
      rightRate: cgstRate,
    }
  }

  const subtotalTotal = products.reduce((sum, product) => sum + getProductSubtotal(product), 0)
  const totalCGST = products.reduce((sum, product) => {
    const subtotal = getProductSubtotal(product)
    const taxPercent = parseTaxPercent(product.tax)
    const cgstRate = taxPercent / 2
    return sum + (subtotal * cgstRate) / 100
  }, 0)
  const totalSGST = products.reduce((sum, product) => {
    const subtotal = getProductSubtotal(product)
    const taxPercent = parseTaxPercent(product.tax)
    const sgstRate = taxPercent / 2
    return sum + (subtotal * sgstRate) / 100
  }, 0)
  const totalTax = totalCGST + totalSGST
  const grandTotal = subtotalTotal + totalTax
  const totalInWords = `${numberToIndianWords(Math.round(grandTotal))} rupee Only.`
  const companyLogoUrl = resolveImageUrl(companyProfile?.companyLogo?.filePath)
  const partnerLogoUrl = resolveImageUrl(
    companyProfile?.documentFooter?.filePath || companyProfile?.documentLogo?.filePath || companyProfile?.companyLogo?.filePath
  )
  const rawDeliveryValue = quotation.quotationDetails?.delivery?.trim() || '3-4 working days'
  const deliveryValue = /^\d+(?:\.\d+)?$/.test(rawDeliveryValue)
    ? `${rawDeliveryValue} working days`
    : rawDeliveryValue.replace(/^within\s+/i, '')
  const rawValidityValue = String(quotation.quotationDetails?.validity || '4').trim()
  const validityValue = /\bdays?\b/i.test(rawValidityValue) ? rawValidityValue : `${rawValidityValue} days`
  const paymentValue = quotation.quotationDetails?.payment?.trim() || 'As per MSA.'
  const customerAddressLines = uniqueTextLines([
    customer?.billToAddress?.addressLine1,
    customer?.billToAddress?.area,
    [customer?.billToAddress?.city, customer?.billToAddress?.state, customer?.billToAddress?.pincode]
      .filter(Boolean)
      .join(', '),
    customer?.billToAddress?.country,
  ])
  const registeredAddressLines = uniqueTextLines(
    (companyProfile?.registeredAddress || companyProfile?.address || '')
      .split(/\r?\n/)
      .concat(
        [companyProfile?.city, companyProfile?.state, companyProfile?.pin]
          .filter((part) => {
            const address = (companyProfile?.registeredAddress || companyProfile?.address || '').toLocaleLowerCase()
            return Boolean(part && !address.includes(part.toLocaleLowerCase()))
          })
      )
  )
  const salespersonName = salesperson?.fullName || salesperson?.employeeName
    || (quotation.createdBy && !/^(admin|director)$/i.test(quotation.createdBy.trim()) ? quotation.createdBy : '—')
  const salespersonPhone = salesperson?.phone || salesperson?.contactNo || '—'

  const termsList: { label?: string; value: string }[] = [
    { label: 'Taxes & Duties', value: 'All Inclusive.' },
    { label: 'Payment Terms', value: paymentValue },
    { label: 'Order Cancellation', value: 'Orders once placed cannot be cancelled under any circumstances.' },
    { label: 'Total in Words', value: totalInWords },
    { label: 'Purchase Order', value: 'PO to be placed in the name of Synov IT Services Pvt Ltd, Bangalore.' },
    { label: 'Delivery', value: `Within ${deliveryValue} from the date of receipt of PO.` },
    { label: 'Quote Validity', value: `This quote is valid for ${validityValue} only. Orders received beyond quote validity will not be accepted.` },
    { value: 'Prices quoted are as per quantity mentioned. Any changes in quantity, prices will change accordingly.' },
    { label: 'Licenses/Subscription', value: 'Synov IT Services Pvt Ltd will only liaise between customer and OEM /Vendor and is responsible only to deliver licenses/subscription as per quote provided. License/Subscription EULA as per OEM/Vendor.' },
    { label: 'Support', value: 'As per OEM/Vendor terms unless mentioned specifically.' },
    { value: 'Courier charges should be borne by the client if the delivery location is outside Bengaluru.' },
    { label: 'Implementation & Training', value: 'The prices quoted do not include Implementation, Training or any other professional services unless mentioned specifically.' },
  ]

  return (
    <div className="quotation-preview-page min-h-full bg-white text-black">
      {isGeneratingBrowserPdf && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-white text-sm text-slate-700" role="status">
          Preparing quotation PDF...
        </div>
      )}
      <style>{`
        .quotation-view-shell {
          width: 100%;
          max-width: 794px;
          margin: 0 auto;
          padding: 20px;
          box-sizing: border-box;
          background: #ffffff;
          color: #000000;
          font-family: "Times New Roman", Times, serif;
        }
        .quotation-frame {
          width: 100%;
          box-sizing: border-box;
          border: 1px solid #000000;
          background: #ffffff;
          color: #000000;
        }
        .quotation-view-shell .quotation-frame * {
          box-sizing: border-box;
          color: #000000 !important;
          font-family: "Times New Roman", Times, serif !important;
          font-size: 12px !important;
          font-weight: normal !important;
          line-height: 15px !important;
        }
        .quotation-header {
          display: grid;
          grid-template-columns: 1fr 1fr;
          grid-template-areas:
            "meta logo"
            "title title";
          align-items: start;
          padding: 8px 10px 4px;
        }
        .quotation-header-meta,
        .quotation-view-shell .quotation-frame .quotation-header-meta * {
          grid-area: meta;
          font-size: 13.33px !important;
          font-weight: bold !important;
          line-height: 17px !important;
        }
        .quotation-view-shell .quotation-frame .quotation-header-title {
          grid-area: title;
          justify-self: center;
          align-self: center;
          margin: 8px 0 5px;
          font-size: 24px !important;
          font-weight: bold !important;
          line-height: 29px !important;
          text-align: center;
          text-decoration: underline;
          text-transform: none;
          white-space: nowrap;
        }
        .quotation-logo {
          grid-area: logo;
          justify-self: end;
          display: flex;
          align-items: center;
          justify-content: flex-end;
        }
        .quotation-logo img {
          display: block;
          width: auto;
          height: 90px;
          object-fit: contain;
        }
        .quotation-section {
          padding: 0 6px;
        }
        .quotation-recipient {
          margin-top: 5px;
        }
        .quotation-subject {
          margin-top: 15px;
          font-weight: bold !important;
        }
        .quotation-view-shell .quotation-frame .quotation-subject * {
          font-weight: bold !important;
        }
        .quotation-view-shell .quotation-frame .quotation-subject {
          font-weight: bold !important;
        }
        .quotation-introduction {
          margin-top: 6px;
        }
        .quotation-products-table {
          width: calc(100% + 2px);
          margin: 21px 0 0 -1px;
          overflow: visible;
        }
        .q-table {
          width: 100%;
          table-layout: fixed;
          border-collapse: separate;
          border-spacing: 0;
        }
        .q-table th,
        .q-table td {
          border: none;
          border-right: 1px solid #000000;
          border-bottom: 1px solid #000000;
          padding: 7px 4px;
          font-size: 10.67px !important;
          line-height: 13px !important;
          text-align: center;
          vertical-align: middle;
        }
        .q-table thead th {
          border-top: 1px solid #000000;
        }
        .quotation-view-shell .quotation-frame .q-table thead th {
          background-color: #f2f2f2 !important;
          color: #000000 !important;
        }
        .quotation-view-shell .quotation-frame .quotation-products-table th {
          font-weight: bold !important;
        }
        .quotation-view-shell .quotation-frame .quotation-products-table td.quotation-description-cell {
          padding: 7px 10px !important;
          overflow-wrap: anywhere !important;
          word-break: break-word !important;
          white-space: normal !important;
          text-align: left !important;
          vertical-align: top !important;
        }
        .q-table tr > *:last-child {
          border-right: none;
        }
        .quotation-view-shell .quotation-frame .quotation-tax-line {
          display: block;
          line-height: 13px !important;
        }
        .quotation-view-shell .quotation-frame .quotation-tax-separator {
          color: #555555 !important;
        }
        .quotation-view-shell .quotation-frame .quotation-grand-total td,
        .quotation-view-shell .quotation-frame .quotation-grand-total td * {
          font-weight: bold !important;
        }
        .quotation-note {
          margin-top: 12px;
          padding: 0 6px;
          page-break-inside: auto;
          break-inside: auto;
        }
        .quotation-view-shell .quotation-frame .quotation-note-heading {
          font-weight: bold !important;
          page-break-after: avoid;
          break-after: avoid;
        }
        .quotation-note-content {
          white-space: pre-wrap;
          overflow-wrap: anywhere;
          orphans: 2;
          widows: 2;
        }
        .quotation-terms {
          margin-top: 21px;
          padding: 0 6px;
        }
        .quotation-view-shell .quotation-frame .quotation-terms-heading {
          font-weight: bold !important;
        }
        .quotation-term {
          font-weight: normal !important;
        }
        .quotation-closing {
          margin-top: 15px;
          padding: 0 6px;
        }
        .quotation-closing p {
          margin: 0;
          font-weight: normal !important;
        }
        .quotation-closing p + p {
          margin-top: 15px;
        }
        .quotation-signoff {
          margin-top: 15px;
        }
        .quotation-signoff div {
          margin: 0;
          font-weight: normal !important;
        }
        .quotation-partner-logo {
          display: flex;
          justify-content: center;
          margin-top: 28px;
        }
        .quotation-partner-logo img {
          display: block;
          width: 97%;
          height: auto;
        }
        .quotation-footer-rule {
          width: 79%;
          margin: 4px auto 22px;
          border-top: 1px solid #2b2b2b;
        }
        .quotation-footer {
          padding: 0 6px 16px;
          text-align: center;
          font-size: 12px !important;
          line-height: 15px !important;
        }
        .quotation-footer > div {
          font-size: 12px !important;
          line-height: 15px !important;
        }
        @layer base {
          .quotation-view-shell .quotation-frame * { font-size: 12px !important; }
          .quotation-view-shell .q-meta div { font-size: 13.33px !important; }
          .quotation-view-shell .q-title { font-size: 24px !important; }
          .quotation-view-shell .q-table th,
          .quotation-view-shell .q-table td,
          .quotation-view-shell .q-table * { font-size: 10.67px !important; }
        }
        @media (max-width: 720px) {
          .quotation-products-table {
            overflow-x: auto;
          }
          .q-table {
            min-width: 690px;
          }
        }
        @page {
          size: A4 portrait;
          margin: 0;
        }
        @media print {
          body * {
            visibility: hidden !important;
          }
          .quotation-view-shell,
          .quotation-view-shell * {
            visibility: visible !important;
          }
          html,
          body,
          #root {
            margin: 0 !important;
            padding: 0 !important;
            width: auto !important;
            height: auto !important;
            max-width: none !important;
            max-height: none !important;
            overflow: visible !important;
            background: #ffffff !important;
            display: block !important;
          }
          .quotation-actions {
            display: none !important;
          }
          .quotation-view-shell {
            width: 100% !important;
            max-width: 194mm !important;
            margin: 0 auto !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          .quotation-products-table {
            overflow: visible !important;
          }
          .q-table {
            min-width: 0 !important;
          }
          .quotation-products-table tr {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }
        .quotation-view-shell {
          max-width: 190mm;
          padding: 0;
          background: #ffffff;
          color: #000000;
          font-family: "Times New Roman", Times, serif;
        }
        .quotation-frame {
          border: 1px solid #000000;
          padding: 15px;
        }
        .quotation-view-shell .quotation-frame * {
          color: #000000 !important;
          font-family: "Times New Roman", Times, serif !important;
          font-size: 11px !important;
          line-height: 14px !important;
        }
        .quotation-header {
          position: relative;
          min-height: 82px;
          grid-template-areas: "meta logo";
          padding: 0;
        }
        .quotation-header-meta,
        .quotation-view-shell .quotation-frame .quotation-header-meta * {
          font-size: 12px !important;
          font-weight: bold !important;
          line-height: 16px !important;
        }
        .quotation-view-shell .quotation-frame .quotation-header-title {
          position: absolute;
          top: 29px;
          left: 50%;
          transform: translateX(-50%);
          margin: 0;
          font-size: 22px !important;
          font-weight: bold !important;
          line-height: 26px !important;
        }
        .quotation-logo img {
          max-width: 100%;
          height: 68px;
        }
        .quotation-section {
          padding: 0;
        }
        .quotation-recipient {
          margin-top: 6px;
        }
        .quotation-subject {
          margin-top: 10px;
          font-weight: bold !important;
        }
        .quotation-introduction {
          margin-top: 8px;
        }
        .quotation-products-table {
          width: 100%;
          margin: 16px 0 0;
          overflow: visible;
        }
        .q-table {
          width: 100%;
          min-width: 0;
          max-width: 100%;
          table-layout: fixed;
          border-collapse: collapse;
          border-spacing: 0;
        }
        .q-table th,
        .q-table td {
          border: 1px solid #000000 !important;
          padding: 6px 3px;
          font-size: 10px !important;
          line-height: 12px !important;
          text-align: center;
          vertical-align: middle;
          overflow-wrap: anywhere;
          word-break: break-word;
          white-space: normal;
        }
        .quotation-view-shell .quotation-frame .q-table td.quotation-description-cell,
        .quotation-view-shell .quotation-frame .q-table td.quotation-description-cell * {
          overflow-wrap: anywhere !important;
          word-break: break-word !important;
          white-space: normal !important;
          text-align: left !important;
          vertical-align: top !important;
        }
        .q-table tbody tr:not(.quotation-grand-total) > td:nth-child(2),
        .q-table tbody tr:not(.quotation-grand-total) > td:nth-child(3) {
          text-align: left;
        }
        .q-table tbody tr:not(.quotation-grand-total) > td:nth-child(5),
        .q-table tbody tr:not(.quotation-grand-total) > td:nth-child(6),
        .q-table tbody tr:not(.quotation-grand-total) > td:nth-child(9) {
          text-align: right;
          font-variant-numeric: tabular-nums;
        }
        .q-table .quotation-grand-total > td:nth-child(4),
        .q-table .quotation-grand-total > td:nth-child(n + 5) {
          text-align: right;
        }
        .quotation-view-shell .quotation-frame .q-table thead th {
          background: #ffffff !important;
          font-weight: bold !important;
        }
        .q-table tr > *:last-child {
          border-right: 1px solid #000000 !important;
        }
        .quotation-view-shell .quotation-frame .quotation-grand-total td,
        .quotation-view-shell .quotation-frame .quotation-grand-total td * {
          font-weight: bold !important;
        }
        .quotation-terms,
        .quotation-closing {
          padding: 0;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        .quotation-terms {
          margin-top: 16px;
        }
        .quotation-view-shell .quotation-frame .quotation-terms-heading {
          font-weight: bold !important;
        }
        .quotation-closing {
          margin-top: 14px;
        }
        .quotation-closing p + p {
          margin-top: 14px;
        }
        .quotation-signoff {
          margin-top: 14px;
        }
        .quotation-footer-block {
          margin-top: 18px;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        .quotation-partner-logo {
          margin-top: 0;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        .quotation-partner-logo img {
          width: 100%;
          height: auto;
          max-height: 30mm;
          object-fit: contain;
        }
        .quotation-footer-rule {
          width: 100%;
          margin: 5px auto 8px;
          border-top: 1px solid #000000;
        }
        .quotation-footer {
          padding: 0 0 8px;
          font-size: 10px !important;
          line-height: 13px !important;
        }
        .quotation-footer > div {
          font-size: 10px !important;
          line-height: 13px !important;
        }
        @page {
          size: A4;
          margin: 10mm;
        }
        @media print {
          .quotation-view-shell {
            width: 190mm !important;
            max-width: 190mm !important;
            margin: 0 auto !important;
            padding: 0 !important;
          }
          .quotation-frame {
            padding: 15px !important;
          }
          .q-table {
            width: 100% !important;
            max-width: 100% !important;
            table-layout: fixed !important;
          }
          .q-table td.quotation-description-cell,
          .q-table td.quotation-description-cell * {
            overflow-wrap: anywhere !important;
            word-break: break-word !important;
            white-space: normal !important;
            text-align: left !important;
            vertical-align: top !important;
          }
          .quotation-terms,
          .quotation-closing,
          .quotation-footer-block,
          .quotation-products-table tr {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
        .quotation-pdf-source {
          position: absolute;
          top: 0;
          left: -10000px;
          width: 190mm;
        }
        .quotation-pdf-source-active {
          position: static;
          width: auto;
        }
        @media print {
          .quotation-pdf-source {
            position: static !important;
            left: auto !important;
            top: auto !important;
            width: auto !important;
          }
          .quotation-full-page {
            display: none !important;
          }
        }
      `}</style>

      <div className={`w-full ${isPdfTab ? 'px-4 py-4 sm:px-6 lg:px-8' : 'p-0'}`}>
        {toast && (
          <Toast
            message={toast}
            onClose={() => setToast(null)}
            type={toast.includes('successfully') ? 'success' : 'error'}
          />
        )}

        {!isPdfTab && (
          <QuotationFullPage
            quotation={quotation}
            companyProfile={companyProfile}
            customer={customer}
            products={products}
            referenceNo={referenceNo}
            subject={subject}
            subtotalTotal={subtotalTotal}
            totalCGST={totalCGST}
            totalSGST={totalSGST}
            grandTotal={grandTotal}
            customerAddressLines={customerAddressLines}
            registeredAddressLines={registeredAddressLines}
            termsList={termsList}
            totalInWords={totalInWords}
            salespersonName={salespersonName}
            salespersonPhone={salespersonPhone}
            companyLogoUrl={companyLogoUrl}
            partnerLogoUrl={partnerLogoUrl}
          />
        )}

        <div className={`quotation-pdf-source${isPdfTab ? ' quotation-pdf-source-active' : ''}`}>
        <div ref={printRef} className="quotation-view-shell">
          <div className="quotation-frame">
            <div className="quotation-header">
              <div className="quotation-header-meta">
                <div>Date: {formatDate(quotation.createdDate)}</div>
                <div>Ref No: {referenceNo}</div>
                <div>GSTIN/UIN: {companyProfile?.gstNo || '—'}</div>
              </div>

              <h1 className="quotation-header-title">Quotation</h1>

              <div className="quotation-logo">
                {companyLogoUrl ? (
                  <img src={companyLogoUrl} alt={companyProfile?.companyName || 'Company logo'} />
                ) : null}
              </div>
            </div>

            <div className="quotation-section quotation-recipient">
              <div>To,</div>
              <div>{quotation.contactPerson || customer?.customerName || '—'}</div>
              <div>{quotation.companyName || customer?.companyName || '—'}</div>
              {customerAddressLines.map((addressLine, index) => (
                <div key={`${addressLine}-${index}`}>{addressLine}</div>
              ))}
            </div>

            <div className="quotation-section quotation-subject">Subject : {subject === '—' ? 'Quote for Accessories' : subject}</div>

            <div className="quotation-section quotation-introduction">
              <div>Dear Sir/Madam,</div>
              <div>We are pleased to send our best quote for the following products enquired.</div>
            </div>

            <div className="quotation-products-table">
              <table className="q-table">
                <colgroup>
                  <col style={{ width: '4.5%' }} />
                  <col style={{ width: '15%' }} />
                  <col style={{ width: '23.5%' }} />
                  <col style={{ width: '6%' }} />
                  <col style={{ width: '10%' }} />
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '8.5%' }} />
                  <col style={{ width: '8.5%' }} />
                  <col style={{ width: '13%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th rowSpan={2}>Sl. No.</th>
                    <th rowSpan={2}>Product</th>
                    <th rowSpan={2}>Description</th>
                    <th rowSpan={2}>Qty</th>
                    <th rowSpan={2}>Unit Price(INR)</th>
                    <th rowSpan={2}>Sub Total(INR)</th>
                    <th colSpan={2}>GST (INR)</th>
                    <th rowSpan={2}>Total Price(INR)</th>
                  </tr>
                  <tr><th>CGST</th><th>SGST</th></tr>
                </thead>
                <tbody>
                  {products.length > 0 ? (
                    products.map((product, index) => {
                      const subtotal = getProductSubtotal(product)
                      const taxPercent = parseTaxPercent(product.tax)
                      const cgstRate = taxPercent / 2
                      const sgstRate = taxPercent / 2
                      const cgst = (subtotal * cgstRate) / 100
                      const sgst = (subtotal * sgstRate) / 100
                      const total = subtotal + cgst + sgst
                      const taxBreakdown = getTaxBreakdown(product.tax)
                      const leftTaxValue = taxBreakdown.leftLabel.toLowerCase().includes('igst') ? (subtotal * taxPercent) / 100 : cgst
                      const rightTaxValue = taxBreakdown.rightLabel.toLowerCase().includes('igst') ? 0 : sgst

                      return (
                        <tr key={`${product.productName || 'product'}-${index}`}>
                          <td>{index + 1}</td>
                          <td>{product.productName || '—'}</td>
                          <td className="quotation-description-cell">{product.productDescription || '—'}</td>
                          <td>{safeNumber(product.quantity)}</td>
                          <td>{formatAmount(product.unitPrice)}</td>
                          <td>{formatAmount(subtotal)}</td>
                          <td>
                            <div className="quotation-tax-line">CGST {taxBreakdown.leftRate ? `${taxBreakdown.leftRate}%` : ''}</div>
                            <div className="quotation-tax-line quotation-tax-separator">-----------</div>
                            <div className="quotation-tax-line">{formatAmount(leftTaxValue)}</div>
                          </td>
                          <td>
                            <div className="quotation-tax-line">SGST {taxBreakdown.rightRate ? `${taxBreakdown.rightRate}%` : ''}</div>
                            <div className="quotation-tax-line quotation-tax-separator">-----------</div>
                            <div className="quotation-tax-line">{formatAmount(rightTaxValue)}</div>
                          </td>
                          <td>{formatAmount(total)}</td>
                        </tr>
                      )
                    })
                  ) : (
                    <tr>
                      <td colSpan={9}>No products added.</td>
                    </tr>
                  )}

                  <tr className="quotation-grand-total">
                    <td></td>
                    <td></td>
                    <td></td>
                    <td colSpan={2}>Grand Total</td>
                    <td>{formatAmount(subtotalTotal)}</td>
                    <td colSpan={2}>{formatAmount(totalCGST + totalSGST)}</td>
                    <td>{formatAmount(grandTotal)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="quotation-terms">
              <div className="quotation-terms-heading">Terms &amp; Conditions:</div>
              {termsList.map((term, index) => (
                <div className="quotation-term" key={`${term.label || term.value}-${index}`}>
                  {index + 1}. {term.label ? `${term.label}: ` : ''}{term.value}
                </div>
              ))}
            </div>

            <div className="quotation-closing">
              <p>Please do not hesitate to contact me in case of any clarifications.</p>
              <p>Thank you for giving us opportunity to serve you. Looking forward to your valuable order.</p>
              <div className="quotation-signoff">
                <div>From {companyProfile?.companyName || 'Synov IT Services Pvt Ltd'}</div>
                <div>{salespersonName}</div>
                <div>Phone: {salespersonPhone}</div>
              </div>
            </div>

            <div className="quotation-footer-block">
              {partnerLogoUrl ? (
                <div className="quotation-partner-logo">
                  <img src={partnerLogoUrl} alt="Company partner logos" />
                </div>
              ) : null}
              <div className="quotation-footer-rule" />
              <div className="quotation-footer">
                {registeredAddressLines.map((addressLine, index) => (
                  <div key={`company-address-${index}`}>{addressLine}</div>
                ))}
                <div>
                  {[
                    companyProfile?.companyContactNo ? `Ph: ${companyProfile.companyContactNo}` : '',
                    companyProfile?.email ? `Email: ${companyProfile.email}` : '',
                    companyProfile?.website ? `URL: ${companyProfile.website}` : '',
                  ].filter(Boolean).join(', ')}
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>

        <div className="quotation-actions mt-4 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
          <button
            type="button"
            onClick={handleEdit}
            disabled={isSendingEmail}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
          >
            <Edit2 className="h-4 w-4" />
            EDIT
          </button>
          <button
            type="button"
            onClick={() => void handleViewAndSendPdf()}
            disabled={isSendingEmail}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
          >
            {isSendingEmail ? (
              <>
                <Loader className="h-4 w-4 animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Mail className="h-4 w-4" />
                View & Send PDF
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={isSendingEmail}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            Print
          </button>
        </div>
      </div>
    </div>
  )
}
