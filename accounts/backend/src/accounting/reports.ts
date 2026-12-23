import { agingBuckets, groupByMonth, lastTwelveMonths, purchaseInvoiceTotals } from '../shared/index.js'
import { BankPayment, FinancialYear, Ledger, PurchaseInvoice, SalesInvoice, Voucher } from '../models.js'
import { fromMinor } from './money.js'
import { listPurchaseInvoices } from './purchaseInvoices.js'
import { Receipt } from './receiptModel.js'
import { listSalesInvoices } from './salesInvoices.js'
import { voucherDto } from './service.js'

type Totals = Map<string, { debit: number; credit: number }>

/** Posted debit/credit per ledger (minor units): vouchers -> $unwind lines -> $match posted/date -> $group by ledgerId. */
async function ledgerTotals(companyId: string, to: string, from?: string): Promise<Totals> {
  const rows = await Voucher.aggregate([
    { $match: { companyId, status: 'posted', voucherDate: from ? { $gte: from, $lte: to } : { $lte: to } } },
    { $unwind: '$lines' },
    { $group: { _id: '$lines.ledgerId', debit: { $sum: '$lines.debit' }, credit: { $sum: '$lines.credit' } } },
  ])
  return new Map(rows.map((r) => [r._id, { debit: r.debit, credit: r.credit }]))
}

const sum = (rows: { v: number }[]) => rows.reduce((total, r) => total + r.v, 0)
const net = (t: Totals, ledgerId: string, side: 'debit' | 'credit') => {
  const x = t.get(ledgerId)
  return x ? (side === 'debit' ? x.debit - x.credit : x.credit - x.debit) : 0
}

export async function trialBalance(companyId: string, to: string) {
  const [ledgers, totals] = await Promise.all([Ledger.find({ companyId }).sort({ code: 1, name: 1 }).lean(), ledgerTotals(companyId, to)])
  // Every ledger appears, including ones with no activity.
  const rows = ledgers.map((l: any) => {
    const t = totals.get(l._id) ?? { debit: 0, credit: 0 }
    return { ledgerId: l._id, code: l.code, name: l.name, nature: l.nature, currentClassification: l.currentClassification, scheduleIIIMap: l.scheduleIIIMap ?? null, debit: fromMinor(t.debit), credit: fromMinor(t.credit), balance: fromMinor(t.debit - t.credit) }
  })
  const debit = sum(ledgers.map((l: any) => ({ v: totals.get(l._id)?.debit ?? 0 })))
  const credit = sum(ledgers.map((l: any) => ({ v: totals.get(l._id)?.credit ?? 0 })))
  return { companyId, asOf: to, rows, totals: { debit: fromMinor(debit), credit: fromMinor(credit), balanced: debit === credit } }
}

const SOURCE_LABEL: Record<string, string> = { purchase_invoice: 'Purchase Invoice', bank_payment: 'Bank Payment', sales_invoice: 'Sale Invoice', receipt: 'Receipt', credit_note: 'Credit Note' }

export async function ledgerReport(companyId: string, ledgerId: string, from: string | undefined, to: string) {
  const rows = await Voucher.aggregate([
    { $match: { companyId, status: 'posted', 'lines.ledgerId': ledgerId, voucherDate: from ? { $gte: from, $lte: to } : { $lte: to } } },
    { $unwind: { path: '$lines', includeArrayIndex: 'lineIndex' } },
    { $match: { 'lines.ledgerId': ledgerId } },
    { $setWindowFields: {
      sortBy: { voucherDate: 1, createdAt: 1, lineIndex: 1 },
      output: { runningBalance: { $sum: { $subtract: ['$lines.debit', '$lines.credit'] }, window: { documents: ['unbounded', 'current'] } } },
    } },
    { $sort: { voucherDate: 1, createdAt: 1, lineIndex: 1 } },
  ])
  // Party = the vendor / payee / buyer on the source document, when there is one.
  const idsOf = (type: string) => rows.filter((r) => r.sourceType === type && r.sourceId).map((r) => r.sourceId)
  const [purchases, payments, sales, receipts] = await Promise.all([
    PurchaseInvoice.find({ companyId, _id: { $in: idsOf('purchase_invoice') } }, 'vendor').lean(),
    BankPayment.find({ companyId, _id: { $in: idsOf('bank_payment') } }, 'payee').lean(),
    SalesInvoice.find({ companyId, _id: { $in: idsOf('sales_invoice') } }, 'buyerName').lean(),
    Receipt.find({ companyId, _id: { $in: idsOf('receipt') } }, 'payer').lean(),
  ])
  const party = new Map<string, string>([...purchases.map((p: any) => [p._id, p.vendor]), ...payments.map((p: any) => [p._id, p.payee]), ...sales.map((p: any) => [p._id, p.buyerName]), ...receipts.map((p: any) => [p._id, p.payer])] as [string, string][])
  return {
    companyId, ledgerId, from: from ?? null, to,
    rows: rows.map((r) => ({
      voucherId: r._id, voucherNumber: r.voucherNumber, voucherType: r.voucherType, voucherDate: r.voucherDate, voucherNarration: r.narration,
      invoiceReference: r.invoiceReference ?? null, externalReference: r.externalReference ?? null,
      lineNumber: r.lineIndex + 1, debit: fromMinor(r.lines.debit), credit: fromMinor(r.lines.credit), narration: r.lines.narration, billReference: r.lines.billReference ?? null,
      runningBalance: fromMinor(r.runningBalance), source: SOURCE_LABEL[r.sourceType] ?? 'Journal Register', party: party.get(r.sourceId) ?? '',
    })),
  }
}

export async function profitAndLoss(companyId: string, from: string | undefined, to: string) {
  const [ledgers, totals] = await Promise.all([Ledger.find({ companyId, nature: { $in: ['income', 'expense'] } }).sort({ nature: 1, code: 1 }).lean(), ledgerTotals(companyId, to, from)])
  const rows = ledgers.filter((l: any) => totals.has(l._id)).map((l: any) => ({
    ledgerId: l._id, code: l.code, name: l.name, nature: l.nature, scheduleIIIMap: l.scheduleIIIMap ?? null,
    minor: net(totals, l._id, l.nature === 'income' ? 'credit' : 'debit'),
  }))
  const income = sum(rows.filter((r) => r.nature === 'income').map((r) => ({ v: r.minor })))
  const expenses = sum(rows.filter((r) => r.nature === 'expense').map((r) => ({ v: r.minor })))
  return { companyId, from: from ?? null, to, rows: rows.map(({ minor, ...r }) => ({ ...r, amount: fromMinor(minor) })), totals: { income: fromMinor(income), expenses: fromMinor(expenses), profit: fromMinor(income - expenses) } }
}

async function balanceSheetAt(companyId: string, asOf: string) {
  const [ledgers, totals] = await Promise.all([Ledger.find({ companyId }).sort({ code: 1 }).lean(), ledgerTotals(companyId, asOf)])
  const withActivity = ledgers.filter((l: any) => totals.has(l._id))
  const classOrder = ['current', 'non_current', 'not_applicable']
  const rows = withActivity.filter((l: any) => ['asset', 'liability', 'equity'].includes(l.nature))
    .sort((a: any, b: any) => a.nature.localeCompare(b.nature) || classOrder.indexOf(a.currentClassification) - classOrder.indexOf(b.currentClassification) || a.code.localeCompare(b.code))
    .map((l: any) => ({ ledgerId: l._id, code: l.code, name: l.name, nature: l.nature, currentClassification: l.currentClassification, scheduleIIIMap: l.scheduleIIIMap ?? null, minor: net(totals, l._id, l.nature === 'asset' ? 'debit' : 'credit') }))
  const profit = sum(withActivity.filter((l: any) => l.nature === 'income' || l.nature === 'expense').map((l: any) => ({ v: net(totals, l._id, 'credit') })))
  const by = (nature: string) => sum(rows.filter((r) => r.nature === nature).map((r) => ({ v: r.minor })))
  const assets = by('asset'), liabilities = by('liability'), equity = by('equity') + profit
  return {
    asOf, rows: rows.map(({ minor, ...r }) => ({ ...r, amount: fromMinor(minor) })), currentYearProfit: fromMinor(profit),
    totals: { assets: fromMinor(assets), liabilities: fromMinor(liabilities), equity: fromMinor(equity), balanced: assets === liabilities + equity },
  }
}

export async function balanceSheet(companyId: string, asOf: string, compareTo?: string) {
  return { companyId, current: await balanceSheetAt(companyId, asOf), previous: compareTo ? await balanceSheetAt(companyId, compareTo) : null }
}

const money = (n: number) => n.toFixed(4)

/** Everything the Accounts Dashboard needs, in one call. */
export async function dashboard(companyId: string, asOf: string) {
  const [ledgers, totals, year] = await Promise.all([
    Ledger.find({ companyId }, 'name nature scheduleIIIMap').lean(),
    ledgerTotals(companyId, asOf),
    FinancialYear.findOne({ companyId, startsOn: { $lte: asOf }, endsOn: { $gte: asOf } }).lean(),
  ])
  const idOf = (name: string) => ledgers.find((l: any) => l.name === name)?._id as string | undefined
  const bal = (name: string, side: 'debit' | 'credit') => { const id = idOf(name); return id ? net(totals, id, side) : 0 }
  // Grouped by Schedule III line, not ledger name, so a second bank account or a renamed ledger still counts.
  const group = (map: string, side: 'debit' | 'credit') => sum(ledgers.filter((l: any) => l.scheduleIIIMap === map).map((l: any) => ({ v: net(totals, l._id, side) })))

  // Financial-year-to-date profit: income minus expense between the FY start and asOf.
  const ytd = await ledgerTotals(companyId, asOf, year?.startsOn)
  const natureNet = (nature: string, side: 'debit' | 'credit') => sum(ledgers.filter((l: any) => l.nature === nature).map((l: any) => ({ v: net(ytd, l._id, side) })))
  const income = natureNet('income', 'credit'), expense = natureNet('expense', 'debit')

  // Sales / purchases per month come from the live documents (cancelled ones drop out), as taxable value.
  const months = lastTwelveMonths(asOf)
  const since = `${months[0]}-01`
  const [salesDocs, purchaseDocs, invoices, saleInvoices, uncleared, draftVouchers, draftPurchases, draftPayments, recent] = await Promise.all([
    SalesInvoice.find({ companyId, status: 'issued', invoiceDate: { $gte: since, $lte: asOf } }, 'invoiceDate computed.taxableTotal').lean(),
    PurchaseInvoice.find({ companyId, status: 'posted', invoiceDate: { $gte: since, $lte: asOf } }).lean(),
    listPurchaseInvoices(companyId),
    listSalesInvoices(companyId),
    BankPayment.aggregate([{ $match: { companyId, status: 'posted', clearance: 'Pending' } }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$amount' } } }]),
    Voucher.countDocuments({ companyId, status: 'draft' }),
    PurchaseInvoice.countDocuments({ companyId, status: 'draft' }),
    BankPayment.countDocuments({ companyId, status: 'draft' }),
    Voucher.find({ companyId, status: 'posted' }).sort({ voucherDate: -1, createdAt: -1 }).limit(10).lean(),
  ])
  const salesByMonth = groupByMonth(salesDocs.map((d: any) => ({ date: d.invoiceDate, amount: d.computed?.taxableTotal ?? 0 })))
  const purchasesByMonth = groupByMonth(purchaseDocs.map((d: any) => ({ date: d.invoiceDate, amount: purchaseInvoiceTotals(d.lines, d.taxMode).taxable })))

  const open = invoices.filter((i) => i.status === 'posted' && i.invoiceDate <= asOf && i.outstanding > 0)
  const overdue = open.filter((i) => Date.parse(i.dueDate ?? i.invoiceDate) < Date.parse(asOf))
  const openSales = saleInvoices.filter((i) => i.status === 'issued' && i.invoiceDate <= asOf).map((i) => ({ invoiceDate: i.invoiceDate, dueDate: i.dueDate, outstanding: Number(i.outstanding) })).filter((i) => i.outstanding > 0)
  const overdueSales = openSales.filter((i) => Date.parse(i.dueDate) < Date.parse(asOf))

  return {
    companyId, asOf,
    balances: {
      cashAndBank: fromMinor(group('Cash and cash equivalents', 'debit')),
      receivables: fromMinor(group('Trade receivables', 'debit')),
      payables: fromMinor(group('Trade payables', 'credit')),
      gstPayable: fromMinor(bal('Output GST', 'credit') - bal('Input GST', 'debit')),
    },
    financialYear: year ? { name: year.name, startsOn: year.startsOn, endsOn: year.endsOn } : null,
    fyToDate: { income: fromMinor(income), expense: fromMinor(expense), profit: fromMinor(income - expense) },
    monthly: months.map((m) => ({ month: m, sales: money(salesByMonth.get(m) ?? 0), purchases: money(purchasesByMonth.get(m) ?? 0) })),
    payablesAging: agingBuckets(open, asOf).map((b) => ({ bucket: b.bucket, amount: money(b.amount) })),
    receivablesAging: agingBuckets(openSales, asOf).map((b) => ({ bucket: b.bucket, amount: money(b.amount) })),
    drafts: { vouchers: draftVouchers, purchaseInvoices: draftPurchases, bankPayments: draftPayments },
    unclearedPayments: { count: uncleared[0]?.count ?? 0, amount: fromMinor(uncleared[0]?.amount ?? 0) },
    overdueBills: { count: overdue.length, amount: money(overdue.reduce((s, i) => s + i.outstanding, 0)) },
    overdueInvoices: { count: overdueSales.length, amount: money(overdueSales.reduce((s, i) => s + i.outstanding, 0)) },
    recentVouchers: recent.map(voucherDto),
  }
}
