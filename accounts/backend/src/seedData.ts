import { Company, FinancialYear, Ledger } from './models.js'

const declaration = 'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.'
const remarksTemplate = 'Being Rental Invoice Raised for the Month of {month} ({seller})'

export const COMPANIES = [
  {
    _id: '3vikram', legalName: '3Vikram Technologies', gstin: '29APPPK7534R1ZR', pan: 'APPPK7534R', booksBeginningDate: '2025-04-01',
    profile: {
      name: '3Vikram Technologies', shortName: '3VIKRAM', legalName: '3Vikram Technologies - 2025-26',
      address: 'No.1/5 Santosh Complex Basavanagudi, Near Armugam Circle, Bengaluru - 560004',
      stateCode: '29', stateName: 'Karnataka', email: 'pavan@3vikram.in', contact: '9901574446,9740997444', msme: 'UDYAM-KR-03-0029793',
      invoicePrefix: '3VT/', eInvoiceDefault: true,
      bank: { holderName: '3VIKRAM TECHNOLOGIES', bankName: 'HDFC BANK', accountNo: '04462000005256', branch: 'BASAVANAGUDI, GANDHI BAZAAR', ifsc: 'HDFC0000446' },
      declaration,
      terms: '1. Interest @24% p.a will be charged on delayed Payments, outstanding payment made only in the form of Demand Draft/ RTGS.\n2. Goods once sold cannot be returned or Exchanged short shipment of materials should be bought to our notice immediately.\n3. Our company is under MSME category. kindly release the payment with in the due date. MSME:UDYAM-KR-03-0029793.',
      remarksTemplate,
    },
  },
  {
    _id: 'synov', legalName: 'SYNOV IT Services Private Limited', gstin: '29ABICS1686C1Z4', pan: 'ABICS1686C', booksBeginningDate: '2023-04-01',
    profile: {
      name: 'SYNOV IT Services Pvt Ltd', shortName: 'KVAS', legalName: 'SYNOV IT SERVICES PRIVATE LIMITED - (23-24)',
      address: '91 Springboard Business Hub Pvt Ltd, Gopala Krishna Complex, No. 45/3, Residency Road, MG Road, Bengaluru-560025',
      stateCode: '29', stateName: 'Karnataka', email: 'Pk.k@synov.in/sales@synov.in', contact: '', cin: 'U72900KA2022PTC159475',
      invoicePrefix: 'SISPL/', eInvoiceDefault: false,
      bank: { holderName: 'SYNOV IT SERVICES PRIVATE LIMITED', bankName: 'ICICI BANK', accountNo: '000000000000000', branch: 'BENGALURU', ifsc: 'ICIC0000000' },
      declaration,
      terms: '1. Interest @24% p.a will be charged on delayed Payments.\n2. Goods once sold cannot be returned or Exchanged. Short shipment of materials should be bought to our notice immediately.',
      remarksTemplate,
    },
  },
]

export const FINANCIAL_YEARS = [
  { name: '2025-26', startsOn: '2025-04-01', endsOn: '2026-03-31' },
  { name: '2026-27', startsOn: '2026-04-01', endsOn: '2027-03-31' },
]

// [code, name, nature, classification, openingBalanceEligible, billWise, scheduleIIIMap] — the 21-ledger chart from SQL 001 + 003.
const C = 'current', N = 'not_applicable'
export const CHART: [string, string, string, string, boolean, boolean, string][] = [
  ['1010', 'Cash', 'asset', C, true, false, 'Cash and cash equivalents'],
  ['1020', 'Main Bank', 'asset', C, true, false, 'Cash and cash equivalents'],
  ['1100', 'Accounts Receivable', 'asset', C, true, true, 'Trade receivables'],
  ['1200', 'Input GST', 'asset', C, true, false, 'Other current assets'],
  ['1300', 'Vendor Advances', 'asset', C, true, true, 'Other current assets'],
  ['2010', 'Accounts Payable', 'liability', C, true, true, 'Trade payables'],
  ['2100', 'Output GST', 'liability', C, true, false, 'Other current liabilities'],
  ['2200', 'Accrued Expenses', 'liability', C, true, false, 'Other current liabilities'],
  ['3010', 'Capital', 'equity', N, true, false, 'Share capital / proprietor capital'],
  ['3020', 'Migration Clearing', 'equity', N, true, false, 'Other equity'],
  ['3030', 'Retained Earnings', 'equity', N, true, false, 'Other equity'],
  ['4010', 'Sales Income', 'income', N, false, false, 'Revenue from operations'],
  ['4020', 'Service Income', 'income', N, false, false, 'Revenue from operations'],
  ['4030', 'Other Income', 'income', N, false, false, 'Other income'],
  ['5010', 'Purchases', 'expense', N, false, false, 'Purchases'],
  ['5020', 'Rent Expense', 'expense', N, false, false, 'Other expenses'],
  ['5030', 'Salaries Expense', 'expense', N, false, false, 'Employee benefits expense'],
  ['5040', 'Utilities Expense', 'expense', N, false, false, 'Other expenses'],
  ['5050', 'Travel Expense', 'expense', N, false, false, 'Other expenses'],
  ['5060', 'Professional Fees', 'expense', N, false, false, 'Other expenses'],
  ['5070', 'Other Expenses', 'expense', N, false, false, 'Other expenses'],
]

/** Idempotent: re-running adds only what is missing and never overwrites edits. */
export async function seedBase() {
  for (const company of COMPANIES) {
    await Company.updateOne({ _id: company._id }, { $setOnInsert: company }, { upsert: true })
    for (const year of FINANCIAL_YEARS) {
      await FinancialYear.updateOne({ companyId: company._id, name: year.name }, { $setOnInsert: { ...year, companyId: company._id } }, { upsert: true })
    }
    for (const [code, name, nature, currentClassification, openingBalanceEligible, billWise, scheduleIIIMap] of CHART) {
      await Ledger.updateOne({ companyId: company._id, code }, { $setOnInsert: { companyId: company._id, code, name, nature, currentClassification, openingBalanceEligible, billWise, scheduleIIIMap } }, { upsert: true })
    }
  }
}
