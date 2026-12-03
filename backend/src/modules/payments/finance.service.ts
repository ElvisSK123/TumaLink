import { Prisma } from "../../generated/prisma/client.ts"
import type { PaymentProvider } from "../../generated/prisma/client.ts"
import { badRequest, conflict, notFound } from "../../lib/errors.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { TRANSPORT_TYPES, requireManagedCompany } from "../companies/company-access.ts"
import { notify, notifyCompany } from "../notifications/notifications.service.ts"
import { applyOutcome } from "./payments.service.ts"

type Tx = Prisma.TransactionClient
const ZERO = new Prisma.Decimal(0)
const PARTNER_EARNINGS = ["TRANSPORTER_EARNING", "SUPPLIER_EARNING"] as const

// ─────────────── Bank transfers (finance confirms against the bank statement) ───────────────

export async function confirmBankTransfer(adminId: string, paymentId: string, input: { bankReference: string; amountReceived: string; note?: string }, ip: string | null) {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } })
  if (!payment || payment.provider !== "BANK_TRANSFER") throw notFound("Bank transfer")
  if (payment.status !== "PENDING") throw conflict("This transfer has already been handled")
  if (!new Prisma.Decimal(input.amountReceived).equals(payment.amount)) {
    throw badRequest(`The amount received must equal the amount due (${payment.currencyCode} ${payment.amount.toString()}). Contact the customer about any difference.`)
  }
  await applyOutcome(paymentId, { status: "SUCCEEDED", providerTransactionId: input.bankReference }, { userId: adminId, note: input.note })
  await audit({ actorId: adminId, action: "payment.bank_confirm", entityType: "Payment", entityId: paymentId, metadata: { bankReference: input.bankReference }, ipAddress: ip })
}

export async function rejectBankTransfer(adminId: string, paymentId: string, reason: string, ip: string | null) {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { booking: { select: { customerId: true, reference: true } } } })
  if (!payment || payment.provider !== "BANK_TRANSFER") throw notFound("Bank transfer")
  if (payment.status !== "PENDING") throw conflict("This transfer has already been handled")
  await prisma.$transaction(async (tx) => {
    await tx.payment.update({ where: { id: paymentId }, data: { status: "FAILED", failureReason: reason } })
    await notify({ userId: payment.booking.customerId, type: "payment.failed", title: `Bank transfer for ${payment.booking.reference} not found`, body: reason, data: { paymentId } }, tx)
    await audit({ actorId: adminId, action: "payment.bank_reject", entityType: "Payment", entityId: paymentId, metadata: { reason }, ipAddress: ip }, tx)
  })
}

// ─────────────── Completion: split the money ───────────────

/**
 * Called inside the "customer confirms delivery" transaction. Records platform revenue and what's owed
 * to the transporter (and supplier). Only paid bookings are split; it runs once per booking.
 */
export async function recordCompletionSplit(tx: Tx, bookingId: string) {
  const booking = await tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: {
      id: true,
      reference: true,
      paidAt: true,
      agreedPrice: true,
      commissionAmount: true,
      materialCost: true,
      supplierCompanyId: true,
      currencyCode: true,
      quotations: { where: { status: "ACCEPTED" }, select: { companyId: true } },
    },
  })
  if (!booking.paidAt || !booking.agreedPrice) return
  const already = await tx.ledgerEntry.count({ where: { bookingId, type: "PLATFORM_COMMISSION" } })
  if (already) return
  const commission = booking.commissionAmount ?? ZERO
  const transporterId = booking.quotations[0]?.companyId ?? null
  const entries: Prisma.LedgerEntryCreateManyInput[] = [
    { type: "PLATFORM_COMMISSION", bookingId, amount: commission, currencyCode: booking.currencyCode, description: `Commission on ${booking.reference}` },
  ]
  if (transporterId) entries.push({ type: "TRANSPORTER_EARNING", bookingId, companyId: transporterId, amount: booking.agreedPrice.minus(commission), currencyCode: booking.currencyCode, description: `Transport for ${booking.reference}` })
  if (booking.supplierCompanyId && booking.materialCost) {
    entries.push({ type: "SUPPLIER_EARNING", bookingId, companyId: booking.supplierCompanyId, amount: booking.materialCost, currencyCode: booking.currencyCode, description: `Material for ${booking.reference}` })
  }
  await tx.ledgerEntry.createMany({ data: entries })
}

// ─────────────── Refunds (cancelled after payment) ───────────────

export async function refundsDue() {
  return prisma.payment.findMany({
    where: { status: "SUCCEEDED", booking: { status: "CANCELLED" } },
    orderBy: { confirmedAt: "asc" },
    select: {
      id: true, reference: true, provider: true, amount: true, currencyCode: true, payerAccount: true, confirmedAt: true, providerTransactionId: true,
      payer: { select: { fullName: true, phone: true, email: true } },
      booking: { select: { id: true, reference: true, cancelledAt: true, cancellationReason: true } },
    },
  })
}

/** Finance records a refund they've made through the provider or bank. TumaLink doesn't move the money itself yet. */
export async function recordRefund(adminId: string, paymentId: string, input: { method: PaymentProvider; externalReference: string }, ip: string | null) {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { booking: { select: { status: true, customerId: true, reference: true } } } })
  if (!payment) throw notFound("Payment")
  if (payment.status !== "SUCCEEDED") throw conflict("Only a successful payment can be refunded")
  if (payment.booking.status !== "CANCELLED") throw conflict("Refunds are for cancelled bookings")
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.payment.updateMany({ where: { id: paymentId, status: "SUCCEEDED" }, data: { status: "REFUNDED", refundedAt: new Date() } })
    if (claimed.count !== 1) throw conflict("This payment was already refunded")
    await tx.ledgerEntry.create({ data: { type: "REFUND", bookingId: payment.bookingId, paymentId, amount: payment.amount, currencyCode: payment.currencyCode, method: input.method, externalReference: input.externalReference, recordedById: adminId, description: `Refund of ${payment.reference}` } })
    await notify({ userId: payment.booking.customerId, type: "payment.refunded", title: `Refund sent for ${payment.booking.reference}`, body: `${payment.currencyCode} ${Number(payment.amount).toLocaleString("en")} was refunded (ref ${input.externalReference}).`, data: { paymentId } }, tx)
    await audit({ actorId: adminId, action: "payment.refund", entityType: "Payment", entityId: paymentId, metadata: input, ipAddress: ip }, tx)
  })
}

// ─────────────── Partner balances & payouts ───────────────

async function sumBy(where: Prisma.LedgerEntryWhereInput) {
  const rows = await prisma.ledgerEntry.groupBy({ by: ["companyId"], where: { ...where, currencyCode: "RWF" }, _sum: { amount: true } })
  return new Map(rows.map((r) => [r.companyId, r._sum.amount ?? ZERO]))
}

/** What TumaLink owes each transporter/supplier: confirmed earnings minus payouts already sent. */
export async function partnerBalances() {
  const [earned, paid] = await Promise.all([sumBy({ type: { in: [...PARTNER_EARNINGS] } }), sumBy({ type: "PAYOUT" })])
  const companyIds = [...earned.keys()].filter((id): id is string => !!id)
  const companies = await prisma.company.findMany({ where: { id: { in: companyIds } }, select: { id: true, legalName: true, tradingName: true, type: true, phone: true } })
  return companies
    .map((c) => {
      const e = earned.get(c.id) ?? ZERO
      const p = paid.get(c.id) ?? ZERO
      return { company: c, earned: e.toString(), paidOut: p.toString(), balance: e.minus(p).toString(), currencyCode: "RWF" }
    })
    .sort((a, b) => Number(b.balance) - Number(a.balance))
}

export async function recordPayout(adminId: string, input: { companyId: string; amount: string; method: PaymentProvider; externalReference: string }, ip: string | null) {
  const amount = new Prisma.Decimal(input.amount)
  if (amount.lessThanOrEqualTo(0)) throw badRequest("Enter an amount above zero")
  return prisma.$transaction(
    async (tx) => {
      const [earned, paid] = await Promise.all([
        tx.ledgerEntry.aggregate({ where: { companyId: input.companyId, type: { in: [...PARTNER_EARNINGS] }, currencyCode: "RWF" }, _sum: { amount: true } }),
        tx.ledgerEntry.aggregate({ where: { companyId: input.companyId, type: "PAYOUT", currencyCode: "RWF" }, _sum: { amount: true } }),
      ])
      const balance = (earned._sum.amount ?? ZERO).minus(paid._sum.amount ?? ZERO)
      if (amount.greaterThan(balance)) throw badRequest(`The payout is more than the balance owed (RWF ${balance.toString()})`)
      const entry = await tx.ledgerEntry.create({ data: { type: "PAYOUT", companyId: input.companyId, amount, currencyCode: "RWF", method: input.method, externalReference: input.externalReference, recordedById: adminId, description: "Payout" } })
      await notifyCompany(input.companyId, { type: "payout.sent", title: "Payout sent", body: `RWF ${Number(amount).toLocaleString("en")} was sent to you (ref ${input.externalReference}).` }, tx)
      await audit({ actorId: adminId, action: "payout.record", entityType: "Company", entityId: input.companyId, metadata: { amount: input.amount, method: input.method, externalReference: input.externalReference }, ipAddress: ip }, tx)
      return entry
    },
    { isolationLevel: "Serializable" },
  )
}

/** A transporter's or supplier's own earnings, payouts and balance. */
export async function myEarnings(userId: string) {
  const company = await requireManagedCompany(userId, [...TRANSPORT_TYPES, "MATERIAL_SUPPLIER"])
  const entries = await prisma.ledgerEntry.findMany({
    where: { companyId: company.id, type: { in: [...PARTNER_EARNINGS, "PAYOUT"] } },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, type: true, amount: true, currencyCode: true, description: true, method: true, externalReference: true, createdAt: true, booking: { select: { id: true, reference: true } } },
  })
  const earned = entries.filter((e) => e.type !== "PAYOUT").reduce((s, e) => s.plus(e.amount), ZERO)
  const paidOut = entries.filter((e) => e.type === "PAYOUT").reduce((s, e) => s.plus(e.amount), ZERO)
  // Paid bookings not yet delivered: earnings that will be confirmed once the customer confirms delivery.
  const upcoming = await prisma.booking.aggregate({
    where: { paidAt: { not: null }, status: { in: ["CONFIRMED", "DRIVER_ASSIGNED", "IN_TRANSIT", "DELIVERED"] }, quotations: { some: { companyId: company.id, status: "ACCEPTED" } } },
    _sum: { agreedPrice: true, commissionAmount: true },
  })
  return {
    companyId: company.id,
    currencyCode: "RWF",
    earned: earned.toString(),
    paidOut: paidOut.toString(),
    balance: earned.minus(paidOut).toString(),
    upcoming: (upcoming._sum.agreedPrice ?? ZERO).minus(upcoming._sum.commissionAmount ?? ZERO).toString(),
    entries,
  }
}

/** Founder's money view. Figures in RWF; nothing is counted until the provider or finance confirms it. */
export async function financeSummary() {
  const sum = async (type: Prisma.LedgerEntryWhereInput["type"]) =>
    ((await prisma.ledgerEntry.aggregate({ where: { type, currencyCode: "RWF" }, _sum: { amount: true } }))._sum.amount ?? ZERO).toString()
  const [collected, refunded, revenue, pendingBank, pendingMobile, refunds, balances] = await Promise.all([
    sum("CUSTOMER_PAYMENT"),
    sum("REFUND"),
    sum("PLATFORM_COMMISSION"),
    prisma.payment.findMany({
      where: { provider: "BANK_TRANSFER", status: "PENDING" },
      orderBy: { createdAt: "asc" },
      select: { id: true, reference: true, amount: true, currencyCode: true, createdAt: true, payer: { select: { fullName: true, phone: true } }, booking: { select: { id: true, reference: true } } },
    }),
    prisma.payment.count({ where: { provider: { in: ["MTN_MOMO", "AIRTEL_MONEY"] }, status: { in: ["PENDING", "INITIATED"] } } }),
    refundsDue(),
    partnerBalances(),
  ])
  const owed = balances.reduce((s, b) => s.plus(b.balance), ZERO)
  return { currencyCode: "RWF", collected, refunded, platformRevenue: revenue, owedToPartners: owed.toString(), pendingBankTransfers: pendingBank, pendingMobilePayments: pendingMobile, refundsDue: refunds, balances }
}

export async function recentPayments(page: number, pageSize: number) {
  const [items, total] = await Promise.all([
    prisma.payment.findMany({
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, reference: true, provider: true, amount: true, currencyCode: true, status: true, failureReason: true, providerTransactionId: true, confirmedAt: true, createdAt: true, payer: { select: { fullName: true } }, booking: { select: { id: true, reference: true } } },
    }),
    prisma.payment.count(),
  ])
  return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
}
