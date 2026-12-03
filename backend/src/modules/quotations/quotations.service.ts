import { Prisma } from "../../generated/prisma/client.ts"
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors.ts"
import { calculateCommission } from "../../lib/money.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { bookingListSelect } from "../bookings/booking-select.ts"
import { effectiveQuotationStatus, QUOTABLE } from "../bookings/lifecycle.ts"
import { TRANSPORT_TYPES, requireManagedCompany } from "../companies/company-access.ts"
import { notify, notifyCompany } from "../notifications/notifications.service.ts"

const MAX_VALIDITY_DAYS = 14

/** Requests this company could serve: open, not their own, matching a vehicle type they have verified. */
export async function openRequests(userId: string) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const categories = await prisma.vehicle.findMany({
    where: { companyId: company.id, verificationStatus: "VERIFIED", availability: { not: "INACTIVE" } },
    select: { categoryId: true },
    distinct: ["categoryId"],
  })
  const categoryIds = categories.map((c) => c.categoryId)
  const items = await prisma.booking.findMany({
    where: {
      status: { in: QUOTABLE },
      customerId: { not: userId },
      quotations: { none: { companyId: company.id } },
      ...(categoryIds.length ? { OR: [{ vehicleCategoryId: { in: categoryIds } }, { vehicleCategoryId: null }] } : { id: "00000000-0000-0000-0000-000000000000" }),
    },
    orderBy: [{ scheduledFor: "asc" }, { createdAt: "asc" }],
    take: 50,
    select: {
      ...bookingListSelect,
      loadType: true,
      weightKg: true,
      loadingHelpers: true,
      materialQuantity: true,
      materialUnit: true,
      material: { select: { name: true } },
      vehicleCategory: { select: { name: true } },
    },
  })
  return { companyVerified: company.verificationStatus === "VERIFIED", hasVerifiedVehicles: categoryIds.length > 0, items }
}

export async function submitQuotation(
  userId: string,
  bookingId: string,
  input: { amount: string; validUntil: Date; message?: string; vehicleId?: string; isReturnLoad?: boolean },
  ip: string | null,
) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  if (company.verificationStatus !== "VERIFIED") throw forbidden("Your business must be verified before you can send quotations")
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true, status: true, customerId: true, reference: true, currencyCode: true, vehicleCategoryId: true } })
  if (!booking) throw notFound("Booking")
  if (booking.customerId === userId) throw badRequest("You can't quote on your own booking")
  if (!QUOTABLE.includes(booking.status)) throw conflict("This booking is no longer taking quotations")
  if (input.validUntil.getTime() > Date.now() + MAX_VALIDITY_DAYS * 86_400_000) throw badRequest(`A quotation can be valid for at most ${MAX_VALIDITY_DAYS} days`)
  if (input.vehicleId) {
    const vehicle = await prisma.vehicle.findFirst({ where: { id: input.vehicleId, companyId: company.id, verificationStatus: "VERIFIED" } })
    if (!vehicle) throw badRequest("Choose one of your verified vehicles")
    if (booking.vehicleCategoryId && vehicle.categoryId !== booking.vehicleCategoryId) throw badRequest("That vehicle isn't the type the customer asked for")
  }
  const existing = await prisma.quotation.findUnique({ where: { bookingId_companyId: { bookingId, companyId: company.id } } })
  if (existing && existing.status !== "WITHDRAWN") throw conflict("You've already quoted on this booking")

  return prisma.$transaction(async (tx) => {
    const data = {
      amount: new Prisma.Decimal(input.amount),
      currencyCode: booking.currencyCode,
      validUntil: input.validUntil,
      message: input.message ?? null,
      vehicleId: input.vehicleId ?? null,
      isReturnLoad: input.isReturnLoad ?? false,
      status: "PENDING" as const,
    }
    const quote = existing
      ? await tx.quotation.update({ where: { id: existing.id }, data })
      : await tx.quotation.create({ data: { ...data, bookingId, companyId: company.id } })
    if (booking.status === "AWAITING_QUOTES") await tx.booking.update({ where: { id: bookingId }, data: { status: "QUOTED" } })
    await notify(
      { userId: booking.customerId, type: "quotation.new", title: `New quotation for ${booking.reference}`, body: `${company.tradingName ?? company.legalName} quoted ${booking.currencyCode} ${Number(input.amount).toLocaleString("en")}.`, data: { bookingId } },
      tx,
    )
    await audit({ actorId: userId, action: "quotation.submit", entityType: "Quotation", entityId: quote.id, metadata: { bookingId, amount: input.amount }, ipAddress: ip }, tx)
    return quote
  })
}

/** If no pending quotations remain, the booking goes back to waiting for quotes. */
async function reopenIfNoQuotes(tx: Prisma.TransactionClient, bookingId: string) {
  const pending = await tx.quotation.count({ where: { bookingId, status: "PENDING", validUntil: { gt: new Date() } } })
  if (pending === 0) await tx.booking.updateMany({ where: { id: bookingId, status: "QUOTED" }, data: { status: "AWAITING_QUOTES" } })
}

export async function withdrawQuotation(userId: string, quotationId: string, ip: string | null) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const quote = await prisma.quotation.findFirst({ where: { id: quotationId, companyId: company.id } })
  if (!quote) throw notFound("Quotation")
  if (quote.status !== "PENDING") throw conflict("Only pending quotations can be withdrawn")
  await prisma.$transaction(async (tx) => {
    await tx.quotation.update({ where: { id: quote.id }, data: { status: "WITHDRAWN" } })
    await reopenIfNoQuotes(tx, quote.bookingId)
    await audit({ actorId: userId, action: "quotation.withdraw", entityType: "Quotation", entityId: quote.id, ipAddress: ip }, tx)
  })
}

export async function myQuotations(userId: string) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const items = await prisma.quotation.findMany({
    where: { companyId: company.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, amount: true, currencyCode: true, status: true, validUntil: true, message: true, isReturnLoad: true, createdAt: true, booking: { select: bookingListSelect }, vehicle: { select: { registrationNumber: true } } },
  })
  return { items: items.map((q) => ({ ...q, status: effectiveQuotationStatus(q.status, q.validUntil) })) }
}

/** Customer accepts one quotation: price is agreed, commission computed, the other quotes are declined. */
export async function acceptQuotation(userId: string, quotationId: string, ip: string | null) {
  const quote = await prisma.quotation.findUnique({
    where: { id: quotationId },
    include: { booking: { select: { id: true, customerId: true, status: true, reference: true, division: true, pickupLocation: { select: { countryCode: true } } } }, company: { select: { legalName: true, tradingName: true } } },
  })
  if (!quote || quote.booking.customerId !== userId) throw notFound("Quotation")
  if (quote.booking.status !== "QUOTED") throw conflict("This booking isn't waiting for a decision")
  if (effectiveQuotationStatus(quote.status, quote.validUntil) !== "PENDING") throw conflict("This quotation has expired or is no longer available")

  const countryCode = quote.booking.pickupLocation.countryCode
  const now = new Date()
  const rule = await prisma.commissionRule.findFirst({
    where: { division: quote.booking.division, countryCode, effectiveFrom: { lte: now }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] },
    orderBy: { effectiveFrom: "desc" },
  })
  if (!rule) throw conflict("No commission rate is configured for this service. Contact TumaLink support.")
  const currency = await prisma.currency.findUniqueOrThrow({ where: { code: quote.currencyCode } })
  const { commission } = calculateCommission(quote.amount, rule.ratePercent, currency.minorUnits)

  return prisma.$transaction(async (tx) => {
    // Guard against a double click / two tabs: only one acceptance can win.
    const claimed = await tx.booking.updateMany({
      where: { id: quote.bookingId, status: "QUOTED" },
      data: { status: "CONFIRMED", agreedPrice: quote.amount, commissionAmount: commission, confirmedAt: now },
    })
    if (claimed.count !== 1) throw conflict("This booking was already confirmed")
    await tx.quotation.update({ where: { id: quote.id }, data: { status: "ACCEPTED" } })
    const others = await tx.quotation.findMany({ where: { bookingId: quote.bookingId, status: "PENDING", NOT: { id: quote.id } }, select: { id: true, companyId: true } })
    await tx.quotation.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { status: "REJECTED" } })
    await notifyCompany(quote.companyId, { type: "quotation.accepted", title: `You won ${quote.booking.reference}`, body: "The customer accepted your quotation. Assign a vehicle and driver.", data: { bookingId: quote.bookingId } }, tx)
    for (const o of others) {
      await notifyCompany(o.companyId, { type: "quotation.declined", title: `${quote.booking.reference} went to another transporter`, body: "Thanks for quoting. The customer chose a different offer.", data: { bookingId: quote.bookingId } }, tx)
    }
    await audit({ actorId: userId, action: "quotation.accept", entityType: "Quotation", entityId: quote.id, metadata: { bookingId: quote.bookingId, amount: quote.amount.toString(), commission: commission.toString(), ratePercent: rule.ratePercent.toString() }, ipAddress: ip }, tx)
    return { bookingId: quote.bookingId, agreedPrice: quote.amount, commissionAmount: commission }
  })
}

export async function rejectQuotation(userId: string, quotationId: string, ip: string | null) {
  const quote = await prisma.quotation.findUnique({ where: { id: quotationId }, include: { booking: { select: { customerId: true, reference: true } } } })
  if (!quote || quote.booking.customerId !== userId) throw notFound("Quotation")
  if (quote.status !== "PENDING") throw conflict("Only pending quotations can be declined")
  await prisma.$transaction(async (tx) => {
    await tx.quotation.update({ where: { id: quote.id }, data: { status: "REJECTED" } })
    await reopenIfNoQuotes(tx, quote.bookingId)
    await notifyCompany(quote.companyId, { type: "quotation.declined", title: `Quotation declined for ${quote.booking.reference}`, body: "The customer declined your quotation.", data: { bookingId: quote.bookingId } }, tx)
    await audit({ actorId: userId, action: "quotation.reject", entityType: "Quotation", entityId: quote.id, ipAddress: ip }, tx)
  })
}
