import { randomUUID } from "node:crypto"
import { Prisma } from "../../generated/prisma/client.ts"
import type { PaymentProvider } from "../../generated/prisma/client.ts"
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors.ts"
import { logger } from "../../lib/logger.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { notify, notifyCompany } from "../notifications/notifications.service.ts"
import { permissionsForRoles } from "../rbac/rbac.service.ts"
import { bankDetails, mobileMoney, testPaymentsEnabled } from "./providers/registry.ts"
import type { CollectionStatus, MobileMoneyKey } from "./providers/types.ts"

type Tx = Prisma.TransactionClient

/** Bookings can be paid once a price is agreed and until a driver is assigned (pay before dispatch). */
const PAYABLE_STATUSES = ["CONFIRMED"] as const
/** A mobile-money request the payer hasn't answered within this time is re-checked less often. */
const FAST_POLL_WINDOW_MS = 10 * 60_000

const paymentSelect = {
  id: true,
  reference: true,
  provider: true,
  amount: true,
  currencyCode: true,
  status: true,
  payerAccount: true,
  failureReason: true,
  providerTransactionId: true,
  confirmedAt: true,
  confirmationNote: true,
  refundedAt: true,
  createdAt: true,
  bookingId: true,
} as const

export async function nextPaymentReference(tx: Tx = prisma) {
  const [row] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('payment_reference_seq') AS n`
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kigali", year: "2-digit", month: "2-digit" }).formatToParts(new Date())
  return `TLP-${parts.find((p) => p.type === "year")!.value}${parts.find((p) => p.type === "month")!.value}-${String(row.n).padStart(6, "0")}`
}

/** What the customer owes: agreed transport price plus any supplier material. */
export function amountDue(b: { agreedPrice: Prisma.Decimal | null; materialCost: Prisma.Decimal | null }) {
  if (!b.agreedPrice) return null
  return b.agreedPrice.plus(b.materialCost ?? 0)
}

const maskPhone = (phone: string) => `${phone.slice(0, 6)}•••${phone.slice(-3)}`

async function loadCustomerBooking(userId: string, bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { id: true, reference: true, customerId: true, status: true, paidAt: true, agreedPrice: true, materialCost: true, currencyCode: true },
  })
  if (!booking || booking.customerId !== userId) throw notFound("Booking")
  return booking
}

/** Payment methods available for a booking, plus the amount due. Nothing is offered that isn't configured. */
export async function paymentOptions(userId: string, bookingId: string) {
  const booking = await loadCustomerBooking(userId, bookingId)
  const due = amountDue(booking)
  const methods = (["MTN_MOMO", "AIRTEL_MONEY"] as MobileMoneyKey[])
    .map((k) => mobileMoney(k))
    .filter((p) => p !== null)
    .map((p) => ({ method: p.key, label: p.label, sandbox: p.isSandbox }))
  const bank = bankDetails()
  const payments = await prisma.payment.findMany({ where: { bookingId }, orderBy: { createdAt: "desc" }, select: paymentSelect })
  return {
    amountDue: due?.toString() ?? null,
    currencyCode: booking.currencyCode,
    payable: PAYABLE_STATUSES.includes(booking.status as (typeof PAYABLE_STATUSES)[number]) && !booking.paidAt && !!due,
    paidAt: booking.paidAt,
    // Shown again while a bank transfer is waiting, so the customer can still see where to pay.
    bank: payments.some((p) => p.provider === "BANK_TRANSFER" && p.status === "PENDING") ? bank : null,
    methods: [
      ...(testPaymentsEnabled() ? [{ method: "TEST" as const, label: "Test payment (no real money)", sandbox: true }] : []),
      ...methods,
      ...(bank ? [{ method: "BANK_TRANSFER" as const, label: "Bank transfer", sandbox: false }] : []),
    ],
    payments,
  }
}

export async function startPayment(userId: string, bookingId: string, input: { method: PaymentProvider; phone?: string }, ip: string | null) {
  const booking = await loadCustomerBooking(userId, bookingId)
  if (booking.paidAt) throw conflict("This booking is already paid")
  if (!PAYABLE_STATUSES.includes(booking.status as (typeof PAYABLE_STATUSES)[number])) throw conflict("Payment opens once you've accepted a quotation")
  const due = amountDue(booking)
  if (!due) throw conflict("No price has been agreed yet")

  // One payment attempt at a time: re-check any open one first.
  const open = await prisma.payment.findFirst({ where: { bookingId, status: { in: ["INITIATED", "PENDING"] } }, orderBy: { createdAt: "desc" } })
  if (open) {
    const refreshed = open.provider === "BANK_TRANSFER" ? open : await refreshPayment(open.id).catch(() => open)
    if (refreshed.status === "PENDING" || refreshed.status === "INITIATED") {
      if (open.provider === "BANK_TRANSFER") throw conflict(`A bank transfer (${open.reference}) is waiting for confirmation. Cancel it first to pay another way.`)
      throw conflict("A payment request is waiting on your phone. Approve it, or wait a few minutes before trying again.")
    }
    if (refreshed.status === "SUCCEEDED") throw conflict("This booking is already paid")
  }

  if (input.method === "BANK_TRANSFER") {
    const bank = bankDetails()
    if (!bank) throw badRequest("Bank transfer isn't available")
    const payment = await prisma.payment.create({
      data: { reference: await nextPaymentReference(), bookingId, payerId: userId, provider: "BANK_TRANSFER", amount: due, currencyCode: booking.currencyCode, status: "PENDING" },
      select: paymentSelect,
    })
    await audit({ actorId: userId, action: "payment.start", entityType: "Payment", entityId: payment.id, metadata: { method: "BANK_TRANSFER", amount: due.toString() }, ipAddress: ip })
    return { payment, bank }
  }

  if (input.method === "TEST") {
    if (!testPaymentsEnabled()) throw badRequest("Test payments are switched off")
    const payment = await prisma.payment.create({
      data: { reference: await nextPaymentReference(), bookingId, payerId: userId, provider: "TEST", amount: due, currencyCode: booking.currencyCode, status: "PENDING" },
      select: { id: true },
    })
    // Confirmed at once through the normal path, so the ledger, notifications and receipt behave as for real money.
    await applyOutcome(payment.id, { status: "SUCCEEDED", providerTransactionId: `TEST-${randomUUID().slice(0, 8).toUpperCase()}` })
    await audit({ actorId: userId, action: "payment.start", entityType: "Payment", entityId: payment.id, metadata: { method: "TEST", amount: due.toString() }, ipAddress: ip })
    return { payment: await prisma.payment.findUniqueOrThrow({ where: { id: payment.id }, select: paymentSelect }), bank: null, sandbox: true }
  }

  if (input.method === "CARD") throw badRequest("Card payments aren't available yet")
  const provider = mobileMoney(input.method)
  if (!provider) throw badRequest(`${input.method === "MTN_MOMO" ? "MTN Mobile Money" : "Airtel Money"} isn't available yet`)
  if (!input.phone) throw badRequest("Enter the mobile money number to charge")

  const requestId = randomUUID()
  const payment = await prisma.payment.create({
    data: {
      reference: await nextPaymentReference(),
      bookingId,
      payerId: userId,
      provider: input.method,
      amount: due,
      currencyCode: booking.currencyCode,
      status: "INITIATED",
      providerReference: requestId,
      payerAccount: maskPhone(input.phone),
    },
    select: paymentSelect,
  })
  try {
    await provider.requestPayment({
      requestId,
      reference: payment.reference,
      amount: due.toFixed(0),
      currency: booking.currencyCode,
      phone: input.phone,
      description: `TumaLink ${booking.reference}`,
    })
  } catch (err) {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: "FAILED", failureReason: err instanceof Error ? err.message : "Request failed" } })
    throw err
  }
  const pending = await prisma.payment.update({ where: { id: payment.id }, data: { status: "PENDING" }, select: paymentSelect })
  await audit({ actorId: userId, action: "payment.start", entityType: "Payment", entityId: payment.id, metadata: { method: input.method, amount: due.toString() }, ipAddress: ip })
  return { payment: pending, bank: null, sandbox: provider.isSandbox }
}

/** Asks the provider for the authoritative status and applies it. Never trusts anything else. */
export async function refreshPayment(paymentId: string) {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } })
  if (!payment) throw notFound("Payment")
  if (payment.status !== "PENDING" && payment.status !== "INITIATED") return payment
  if (payment.provider === "BANK_TRANSFER" || payment.provider === "CARD" || payment.provider === "TEST" || !payment.providerReference) return payment
  const provider = mobileMoney(payment.provider)
  if (!provider) return payment
  let outcome: CollectionStatus
  try {
    outcome = await provider.getStatus(payment.providerReference)
  } finally {
    await prisma.payment.update({ where: { id: paymentId }, data: { lastCheckedAt: new Date() } })
  }
  await applyOutcome(paymentId, outcome)
  return prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })
}

/**
 * Applies a confirmed provider (or finance) outcome. Idempotent: only an open payment can change,
 * so a callback and the poller racing each other record the money once.
 */
export async function applyOutcome(paymentId: string, outcome: CollectionStatus, confirmedBy?: { userId: string; note?: string }) {
  if (outcome.status === "PENDING") return
  await prisma.$transaction(async (tx) => {
    const now = new Date()
    if (outcome.status === "FAILED") {
      await tx.payment.updateMany({ where: { id: paymentId, status: { in: ["INITIATED", "PENDING"] } }, data: { status: "FAILED", failureReason: outcome.reason } })
      return
    }
    const claimed = await tx.payment.updateMany({
      where: { id: paymentId, status: { in: ["INITIATED", "PENDING"] } },
      data: { status: "SUCCEEDED", confirmedAt: now, providerTransactionId: outcome.providerTransactionId, confirmedById: confirmedBy?.userId ?? null, confirmationNote: confirmedBy?.note ?? null },
    })
    if (claimed.count !== 1) return
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { booking: { select: { id: true, reference: true, customerId: true, supplierCompanyId: true, agreedPrice: true, materialCost: true, quotations: { where: { status: "ACCEPTED" }, select: { companyId: true } } } } },
    })
    await tx.ledgerEntry.create({
      data: { type: "CUSTOMER_PAYMENT", bookingId: payment.bookingId, paymentId, amount: payment.amount, currencyCode: payment.currencyCode, method: payment.provider, externalReference: outcome.providerTransactionId, description: `Payment ${payment.reference}` },
    })
    const due = amountDue(payment.booking)
    if (due && payment.amount.greaterThanOrEqualTo(due)) await tx.booking.update({ where: { id: payment.bookingId }, data: { paidAt: now } })
    await notify({ userId: payment.booking.customerId, type: "payment.succeeded", title: `Payment received for ${payment.booking.reference}`, body: `${payment.currencyCode} ${Number(payment.amount).toLocaleString("en")} confirmed (${payment.reference}).`, data: { bookingId: payment.bookingId, paymentId } }, tx)
    const transporter = payment.booking.quotations[0]?.companyId
    if (transporter) await notifyCompany(transporter, { type: "payment.succeeded", title: `${payment.booking.reference} is paid`, body: "The customer's payment is confirmed. You can dispatch a vehicle and driver.", data: { bookingId: payment.bookingId } }, tx)
    if (payment.booking.supplierCompanyId) await notifyCompany(payment.booking.supplierCompanyId, { type: "payment.succeeded", title: `Order ${payment.booking.reference} is paid`, body: "Prepare the material for collection.", data: { bookingId: payment.bookingId } }, tx)
    await audit({ actorId: confirmedBy?.userId ?? null, action: "payment.succeeded", entityType: "Payment", entityId: paymentId, metadata: { providerTransactionId: outcome.providerTransactionId, amount: payment.amount.toString() } }, tx)
  })
}

/** Customer cancels an open bank-transfer instruction (e.g. to pay by MoMo instead). */
export async function cancelPendingBankTransfer(userId: string, paymentId: string) {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { booking: { select: { customerId: true } } } })
  if (!payment || payment.booking.customerId !== userId) throw notFound("Payment")
  if (payment.provider !== "BANK_TRANSFER" || payment.status !== "PENDING") throw conflict("Only a pending bank transfer can be cancelled")
  await prisma.payment.update({ where: { id: paymentId }, data: { status: "CANCELLED", failureReason: "Cancelled by the customer" } })
}

/** A payment is visible to its payer, finance/admins, and the booking's transporter/supplier (status only). */
export async function getPayment(userId: string, roles: string[], paymentId: string, refresh = false) {
  if (refresh) await refreshPayment(paymentId).catch((err) => logger.warn({ err }, "payment refresh failed"))
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      ...paymentSelect,
      payerId: true,
      payer: { select: { fullName: true, email: true, phone: true } },
      booking: {
        select: {
          reference: true,
          division: true,
          cargoDescription: true,
          agreedPrice: true,
          materialCost: true,
          materialQuantity: true,
          materialUnit: true,
          material: { select: { name: true } },
          pickupLocation: { select: { addressLine: true, city: true } },
          dropoffLocation: { select: { addressLine: true, city: true } },
          supplierCompany: { select: { legalName: true, tradingName: true } },
          quotations: { where: { status: "ACCEPTED" }, select: { company: { select: { legalName: true, tradingName: true } } } },
        },
      },
    },
  })
  if (!payment) throw notFound("Payment")
  const perms = await permissionsForRoles(roles)
  if (payment.payerId !== userId && !perms.has("admin:finance") && !perms.has("admin:bookings")) throw forbidden("You can't see this payment")
  return payment
}

/** Callback from MTN: identifies the payment, then re-checks the status with MTN (the body is never trusted). */
export async function handleMomoCallback(referenceId: string | undefined, externalId: string | undefined) {
  const payment = await prisma.payment.findFirst({
    where: { provider: "MTN_MOMO", OR: [...(referenceId ? [{ providerReference: referenceId }] : []), ...(externalId ? [{ reference: externalId }] : [])] },
    select: { id: true },
  })
  if (!payment) return
  await refreshPayment(payment.id)
}

let poller: NodeJS.Timeout | null = null
/**
 * Background status checks for mobile-money payments, so payments complete even without public
 * callbacks (local development) or if a callback is lost. Every 15 s for new requests, then every 5 min for 24 h.
 */
export function startPaymentPoller() {
  if (poller) return
  const tick = async () => {
    const now = Date.now()
    const open = await prisma.payment.findMany({
      where: { status: { in: ["PENDING", "INITIATED"] }, provider: { in: ["MTN_MOMO", "AIRTEL_MONEY"] }, createdAt: { gt: new Date(now - 24 * 3600_000) } },
      select: { id: true, createdAt: true, lastCheckedAt: true },
      take: 50,
    })
    for (const p of open) {
      const interval = now - p.createdAt.getTime() < FAST_POLL_WINDOW_MS ? 15_000 : 5 * 60_000
      if (p.lastCheckedAt && now - p.lastCheckedAt.getTime() < interval) continue
      await refreshPayment(p.id).catch((err) => logger.warn({ err, paymentId: p.id }, "payment status check failed"))
    }
  }
  poller = setInterval(() => void tick().catch((err) => logger.error({ err }, "payment poller failed")), 15_000)
  poller.unref()
}
export function stopPaymentPoller() {
  if (poller) clearInterval(poller)
  poller = null
}
