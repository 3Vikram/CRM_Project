// The only writer of vouchers. The Postgres triggers' rules live here:
//  - posted vouchers are immutable: every mutation filters {status:'draft'} (or the expected state), so the guard is atomic;
//  - posting needs >= 2 lines, balanced totals and exactly one positive side per line;
//  - audit events are insert-only (see models.ts); one reversal per voucher is a unique partial index.
import type { ClientSession } from 'mongoose'
import type { CreateVoucher } from '../shared/index.js'
import type { Actor } from '../auth/token.js'
import { withTransaction } from '../db.js'
import { AuditEvent, Company, Counter, FinancialYear, Ledger, PeriodLock, Voucher } from '../models.js'
import { assertBalanced, fromMinor, toMinor } from './money.js'
import { AccountingError, ConflictError, NotFoundError } from './errors.js'

const managementRoles = new Set(['administrator', 'accountant'])
type Session = ClientSession
type VoucherState = { status: 'draft' | 'posted'; approvedBy?: string; postedBy?: string; postedAt?: Date }

const opt = { new: true } as const

export async function audit(session: Session, companyId: string | null, actorId: string, action: string, entityId: string, metadata: object = {}, entityType = 'voucher') {
  await AuditEvent.create([{ companyId, actorId, action, entityType, entityId, metadata }], { session })
}

async function requireMakerChecker(session: Session, companyId: string): Promise<boolean> {
  const company = await Company.findById(companyId).session(session).lean()
  return company?.requireMakerChecker ?? true
}

async function assertPeriodOpen(session: Session, companyId: string, date: string) {
  if (await PeriodLock.exists({ companyId, reopenedAt: null, lockedThrough: { $gte: date } }).session(session)) {
    throw new AccountingError('The accounting period is locked', 423, 'PERIOD_LOCKED')
  }
}

/** Open financial year + period lock + ledger checks. Returns the financial year id the voucher belongs to. */
async function validatePostingContext(session: Session, voucher: Pick<CreateVoucher, 'companyId' | 'voucherDate' | 'voucherType' | 'narration' | 'lines'>): Promise<string> {
  const { companyId, voucherDate } = voucher
  const year = await FinancialYear.findOne({ companyId, startsOn: { $lte: voucherDate }, endsOn: { $gte: voucherDate }, closedAt: null }).session(session).lean()
  if (!year) throw new AccountingError('Voucher date is outside an open financial year', 422, 'FINANCIAL_YEAR_CLOSED')
  await assertPeriodOpen(session, companyId, voucherDate)
  const ledgerIds = [...new Set(voucher.lines.map((line) => line.ledgerId))]
  const ledgers = await Ledger.find({ companyId, active: true, _id: { $in: ledgerIds } }, 'name openingBalanceEligible').session(session).lean()
  if (ledgers.length !== ledgerIds.length) throw new AccountingError('Every ledger must be active and belong to the selected company', 422, 'INVALID_LEDGER')
  if (voucher.voucherType === 'opening') {
    if (ledgers.some((l: any) => !l.openingBalanceEligible)) throw new AccountingError('Opening vouchers may use only opening-balance eligible ledgers', 422, 'OPENING_LEDGER_INELIGIBLE')
    if (ledgers.some((l: any) => l.name === 'Migration Clearing') && voucher.narration.trim().length < 10) throw new AccountingError('Opening vouchers using Migration Clearing require an explanation', 422, 'MIGRATION_CLEARING_REASON_REQUIRED')
  }
  return year._id as string
}

/** Per-(company, FY, type) sequence: JOURNAL-000001. An atomic $inc upsert replaces voucher_sequences. */
async function nextVoucherNumber(session: Session, companyId: string, financialYearId: string, type: string) {
  const counter = await Counter.findOneAndUpdate({ _id: `${companyId}:${financialYearId}:${type}` }, { $inc: { seq: 1 } }, { ...opt, upsert: true, session }).lean()
  return `${type.toUpperCase().replaceAll('_', '-')}-${String(counter!.seq).padStart(6, '0')}`
}

const storedLines = (lines: CreateVoucher['lines']) => lines.map((line) => ({
  ledgerId: line.ledgerId,
  debit: line.side === 'debit' ? toMinor(line.amount) : 0,
  credit: line.side === 'credit' ? toMinor(line.amount) : 0,
  narration: line.narration ?? '',
  partyId: line.partyId, billReference: line.billReference, costCentreId: line.costCentreId,
}))

/** Inserts a voucher (draft unless `state` says otherwise) or returns the one already stored under the same idempotency key. */
async function insertVoucher(session: Session, input: CreateVoucher, actor: Actor, state: VoucherState = { status: 'draft' }) {
  assertBalanced(input.lines)
  const existing = await Voucher.findOne({ companyId: input.companyId, idempotencyKey: input.idempotencyKey }).session(session).lean()
  if (existing) return existing
  const financialYearId = await validatePostingContext(session, input)
  const voucherNumber = await nextVoucherNumber(session, input.companyId, financialYearId, input.voucherType)
  const [created] = await Voucher.create([{
    companyId: input.companyId, financialYearId, voucherType: input.voucherType, voucherNumber, voucherDate: input.voucherDate,
    narration: input.narration, externalReference: input.externalReference, invoiceReference: input.invoiceReference,
    idempotencyKey: input.idempotencyKey, sourceType: input.sourceType, sourceId: input.sourceId,
    createdBy: actor.id, lines: storedLines(input.lines), ...state,
  }], { session })
  await audit(session, input.companyId, actor.id, 'voucher.created', created._id, { number: voucherNumber })
  return created.toObject()
}

export const createVoucher = (input: CreateVoucher, actor: Actor) => withTransaction(async (s) => voucherDto(await insertVoucher(s, input, actor)))

const STEPS = { submit: ['draft', 'submitted', 'submittedBy'], approve: ['submitted', 'approved', 'approvedBy'], post: ['approved', 'posted', 'postedBy'] } as const
type Action = keyof typeof STEPS

async function transitionIn(session: Session, companyId: string, voucherId: string, action: Action, actor: Actor, opts: { skipMakerChecker?: boolean } = {}) {
  const voucher = await Voucher.findOne({ _id: voucherId, companyId }).session(session).lean()
  if (!voucher) throw new NotFoundError('Voucher not found')
  const [from, to, actorField] = STEPS[action]
  if (voucher.status !== from) throw new ConflictError(`Voucher must be ${from} before it can be ${to}`)
  if (action === 'submit' && voucher.createdBy !== actor.id && !managementRoles.has(actor.role)) throw new AccountingError('Only the maker or accounting management may submit this voucher', 403, 'FORBIDDEN')
  const selfApproving = action === 'approve' && voucher.createdBy === actor.id
  if (selfApproving && !opts.skipMakerChecker) throw new AccountingError('Maker and approver must be different users', 403, 'MAKER_CHECKER_REQUIRED')
  if (action === 'approve' && !opts.skipMakerChecker && actor.role !== 'approver' && !managementRoles.has(actor.role)) throw new AccountingError('Approver role is required', 403, 'FORBIDDEN')
  if (action === 'post') {
    if (!managementRoles.has(actor.role)) throw new AccountingError('Accountant or administrator role is required to post', 403, 'FORBIDDEN')
    assertPostable(voucher.lines)
    await assertPeriodOpen(session, companyId, voucher.voucherDate)
  }
  // The status in the filter makes the transition atomic: a concurrent or repeated call matches nothing.
  const updated = await Voucher.findOneAndUpdate(
    { _id: voucherId, companyId, status: from },
    { $set: { status: to, [actorField]: actor.id, ...(action === 'post' ? { postedAt: new Date() } : {}) } },
    { ...opt, session },
  ).lean()
  if (!updated) throw new ConflictError(`Voucher must be ${from} before it can be ${to}`)
  await audit(session, companyId, actor.id, selfApproving ? 'voucher.self_approved' : `voucher.${to}`, voucherId)
  return updated
}

function assertPostable(lines: Array<{ debit: number; credit: number }>) {
  if (lines.length < 2 || lines.some((l) => (l.debit > 0) === (l.credit > 0))) throw new AccountingError('Voucher must contain at least two lines, each with exactly one positive side', 422, 'UNBALANCED_VOUCHER')
  if (lines.reduce((sum, l) => sum + l.debit, 0) !== lines.reduce((sum, l) => sum + l.credit, 0)) throw new AccountingError('Total debits must equal total credits', 422, 'UNBALANCED_VOUCHER')
}

export const transitionVoucher = (companyId: string, voucherId: string, action: Action, actor: Actor) =>
  withTransaction(async (s) => voucherDto(await transitionIn(s, companyId, voucherId, action, actor)))

const skip = { skipMakerChecker: true }
async function submitApprovePost(session: Session, companyId: string, voucherId: string, actor: Actor) {
  await transitionIn(session, companyId, voucherId, 'submit', actor, skip)
  await transitionIn(session, companyId, voucherId, 'approve', actor, skip)
  return transitionIn(session, companyId, voucherId, 'post', actor, skip)
}

function assertCanPostDirect(actor: Actor) {
  if (!managementRoles.has(actor.role)) throw new AccountingError('Accountant or administrator role is required to post', 403, 'FORBIDDEN')
}

/** submit -> approve -> post in one transaction. Only management roles, and only while the company has maker-checker switched off. */
export async function postDirect(companyId: string, voucherId: string, actor: Actor) {
  assertCanPostDirect(actor)
  return withTransaction(async (s) => {
    if (await requireMakerChecker(s, companyId)) throw new AccountingError('This company requires maker-checker approval; use submit/approve/post', 409, 'MAKER_CHECKER_REQUIRED')
    return voucherDto(await submitApprovePost(s, companyId, voucherId, actor))
  })
}

/** Create + post in the caller's transaction. Used by purchase invoices, bank payments and sale invoices. */
export async function createAndPostVoucher(session: Session, input: CreateVoucher, actor: Actor) {
  assertCanPostDirect(actor)
  if (await requireMakerChecker(session, input.companyId)) throw new AccountingError('This company requires maker-checker approval; use submit/approve/post', 409, 'MAKER_CHECKER_REQUIRED')
  const voucher = await insertVoucher(session, input, actor)
  if (voucher.status === 'posted') return voucher
  return submitApprovePost(session, input.companyId, voucher._id, actor)
}

/** Posts the mirror-image voucher. Idempotent: a voucher that was already reversed returns its existing reversal. */
export async function reverseVoucherIn(session: Session, companyId: string, voucherId: string, reversalDate: string, idempotencyKey: string, reason: string, actor: Actor) {
  const original = await Voucher.findOne({ _id: voucherId, companyId, status: 'posted' }).session(session).lean()
  if (!original) throw new NotFoundError('Posted voucher not found')
  const existing = await Voucher.findOne({ companyId, sourceType: 'reversal', sourceId: voucherId }).session(session).lean()
  if (existing) return existing
  const input: CreateVoucher = {
    companyId, voucherType: 'reversal', voucherDate: reversalDate, narration: reason, idempotencyKey, sourceType: 'reversal', sourceId: voucherId,
    lines: original.lines.map((l: any) => ({
      ledgerId: l.ledgerId, side: l.debit > 0 ? 'credit' : 'debit', amount: fromMinor(l.debit > 0 ? l.debit : l.credit), narration: l.narration,
      ...(l.partyId ? { partyId: l.partyId } : {}), ...(l.billReference ? { billReference: l.billReference } : {}), ...(l.costCentreId ? { costCentreId: l.costCentreId } : {}),
    })),
  }
  const reversal = await insertVoucher(session, input, actor, { status: 'posted', approvedBy: actor.id, postedBy: actor.id, postedAt: new Date() })
  await audit(session, companyId, actor.id, 'voucher.reversed', voucherId, { reversalVoucherId: reversal._id, reason })
  return reversal
}

export const reverseVoucher = (companyId: string, voucherId: string, reversalDate: string, idempotencyKey: string, reason: string, actor: Actor) =>
  withTransaction(async (s) => voucherDto(await reverseVoucherIn(s, companyId, voucherId, reversalDate, idempotencyKey, reason, actor)))

export function voucherDto(v: any) {
  return {
    id: v._id, companyId: v.companyId, voucherType: v.voucherType, voucherNumber: v.voucherNumber, voucherDate: v.voucherDate,
    status: v.status, narration: v.narration, externalReference: v.externalReference ?? null, invoiceReference: v.invoiceReference ?? null,
    sourceType: v.sourceType, sourceId: v.sourceId ?? null, createdBy: v.createdBy, createdAt: v.createdAt,
    lines: (v.lines ?? []).map((l: any) => ({ id: String(l._id), ledgerId: l.ledgerId, debit: fromMinor(l.debit), credit: fromMinor(l.credit), narration: l.narration })),
  }
}

export async function listVouchers(companyId: string, voucherType?: string) {
  const vouchers = await Voucher.find({ companyId, ...(voucherType ? { voucherType } : {}) }).sort({ voucherDate: -1, createdAt: -1 }).lean()
  return vouchers.map(voucherDto)
}

export async function getVoucher(companyId: string, voucherId: string) {
  const voucher = await Voucher.findOne({ _id: voucherId, companyId }).lean()
  if (!voucher) throw new NotFoundError('Voucher not found')
  return voucherDto(voucher)
}

/** Why a {status:'draft'} guarded write matched nothing: the voucher is missing, or it has already moved on. */
async function explainDraftMiss(session: Session, companyId: string, voucherId: string, conflict: string): Promise<never> {
  if (!(await Voucher.exists({ _id: voucherId, companyId }).session(session))) throw new NotFoundError('Voucher not found')
  throw new ConflictError(conflict)
}

/** Replaces a draft voucher's header and lines. The financial year is recomputed from the (possibly changed) date. */
export async function updateDraftVoucher(companyId: string, voucherId: string, input: CreateVoucher, actor: Actor) {
  return withTransaction(async (s) => {
    assertBalanced(input.lines)
    const current = await Voucher.findOne({ _id: voucherId, companyId, status: 'draft' }).session(s).lean()
    if (!current) return explainDraftMiss(s, companyId, voucherId, 'Only draft vouchers can be edited')
    const financialYearId = await validatePostingContext(s, input)
    // Numbers are unique per financial year, so a draft that moves to another year takes that year's next number.
    const voucherNumber = financialYearId === current.financialYearId ? current.voucherNumber : await nextVoucherNumber(s, companyId, financialYearId, current.voucherType)
    const updated = await Voucher.findOneAndUpdate({ _id: voucherId, companyId, status: 'draft' }, {
      $set: { financialYearId, voucherNumber, voucherDate: input.voucherDate, narration: input.narration, externalReference: input.externalReference ?? null, invoiceReference: input.invoiceReference ?? null, lines: storedLines(input.lines) },
    }, { ...opt, session: s }).lean()
    if (!updated) return explainDraftMiss(s, companyId, voucherId, 'Only draft vouchers can be edited')
    await audit(s, companyId, actor.id, 'voucher.updated', voucherId)
    return voucherDto(updated)
  })
}

/** Deletes a draft voucher outright — it never posted, so it has no ledger impact to reverse. */
export async function deleteDraftVoucher(companyId: string, voucherId: string, actor: Actor) {
  return withTransaction(async (s) => {
    const deleted = await Voucher.findOneAndDelete({ _id: voucherId, companyId, status: 'draft' }, { session: s })
    if (!deleted) return explainDraftMiss(s, companyId, voucherId, 'Only draft vouchers can be cancelled this way; reverse a posted voucher instead')
    await audit(s, companyId, actor.id, 'voucher.deleted', voucherId)
  })
}
