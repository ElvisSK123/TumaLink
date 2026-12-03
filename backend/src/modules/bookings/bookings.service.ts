import { Prisma } from "../../generated/prisma/client.ts"
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors.ts"
import { roundMoney } from "../../lib/money.ts"
import { pageResult } from "../../lib/pagination.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { notifyCompany } from "../notifications/notifications.service.ts"
import { permissionsForRoles } from "../rbac/rbac.service.ts"
import { bookingDetailSelect, bookingListSelect } from "./booking-select.ts"
import type { CreateBookingInput, listBookingsQuery } from "./bookings.schemas.ts"
import { bookingReference, canTransition, CUSTOMER_CANCELLABLE, effectiveQuotationStatus } from "./lifecycle.ts"
import type { z } from "zod"
import { tryRoute } from "../maps/maps.service.ts"
import { recordCompletionSplit } from "../payments/finance.service.ts"
import { notify } from "../notifications/notifications.service.ts"

type Tx = Prisma.TransactionClient
type Place = { addressLine: string; city: string; district?: string; countryCode: string; latitude?: number | null; longitude?: number | null; placeId?: string | null }

const UNIT_TEXT = { CUBIC_METRE: "m³", TONNE: "t", TRUCKLOAD: "truckloads" } as const

const createPlace = (tx: Tx, p: Place) =>
  tx.location.create({
    data: { addressLine: p.addressLine, city: p.city, district: p.district ?? null, countryCode: p.countryCode, latitude: p.latitude ?? null, longitude: p.longitude ?? null, placeId: p.placeId ?? null },
    select: { id: true },
  })

async function nextReference(tx: Tx) {
  const [row] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('booking_reference_seq') AS n`
  return bookingReference(row.n)
}

export async function createBooking(userId: string, input: CreateBookingInput, ip: string | null) {
  const service = await prisma.service.findUnique({ where: { key: input.serviceKey } })
  if (!service || !service.isActive || service.division !== input.division) throw badRequest("Choose a service from this division")

  const pickupCountry = input.pickup?.countryCode ?? "RW"
  const crossBorder = pickupCountry !== input.dropoff.countryCode
  if (crossBorder && input.division !== "FREIGHT") throw badRequest("Cross-border trips are only available for freight")
  if (crossBorder !== (service.key === "FREIGHT_CROSS_BORDER") && input.division === "FREIGHT") {
    throw badRequest(crossBorder ? "Choose the cross-border freight service for trips outside Rwanda" : "Cross-border freight needs a destination outside the pickup country")
  }
  const pickupCountryRow = await prisma.country.findUnique({ where: { code: pickupCountry }, select: { currencyCode: true, isActive: true, currency: { select: { minorUnits: true } } } })
  if (!pickupCountryRow?.isActive) throw badRequest("TumaLink doesn't operate pickups in that country yet")

  if (input.vehicleCategoryId) {
    const category = await prisma.vehicleCategory.findUnique({ where: { id: input.vehicleCategoryId } })
    if (!category || !category.divisions.includes(input.division)) throw badRequest("That vehicle type isn't offered for this service")
    if (input.division === "FREIGHT" && input.weightKg > category.maxCapacityKg && input.loadType === "FULL_TRUCKLOAD") {
      throw badRequest(`A ${category.name} carries at most ${category.maxCapacityKg.toLocaleString()} kg. Choose a bigger vehicle or split the load.`)
    }
  }

  // Materials: either an existing supplier offer (pickup = supplier site) or a material + quantity with a pickup address.
  let materials: {
    materialId: string
    quantity: Prisma.Decimal
    unit: "CUBIC_METRE" | "TONNE" | "TRUCKLOAD"
    supplierCompanyId: string | null
    supplierMaterialId: string | null
    unitPrice: Prisma.Decimal | null
    cost: Prisma.Decimal | null
    supplierPickup: Place | null
    materialName: string
  } | null = null
  if (input.division === "MATERIALS") {
    const needsMaterial = service.key === "MATERIALS_DELIVERY"
    if (input.supplierMaterialId) {
      const offer = await prisma.supplierMaterial.findUnique({
        where: { id: input.supplierMaterialId },
        include: { material: true, company: { include: { address: true } } },
      })
      if (!offer || !offer.isAvailable || offer.company.verificationStatus !== "VERIFIED") throw badRequest("That supplier offer is no longer available")
      if (!input.quantity) throw badRequest("Enter the quantity you need")
      const quantity = new Prisma.Decimal(input.quantity)
      if (quantity.lessThan(offer.minimumOrder)) throw badRequest(`The minimum order is ${offer.minimumOrder.toString()}`)
      materials = {
        materialId: offer.materialId,
        quantity,
        unit: offer.unit,
        supplierCompanyId: offer.companyId,
        supplierMaterialId: offer.id,
        unitPrice: offer.pricePerUnit,
        cost: roundMoney(quantity.mul(offer.pricePerUnit), pickupCountryRow.currency.minorUnits),
        supplierPickup: {
          addressLine: offer.sourceSite ?? offer.company.address?.addressLine ?? offer.company.legalName,
          city: offer.company.address?.city ?? "",
          countryCode: offer.company.countryCode,
          latitude: offer.company.address?.latitude ? Number(offer.company.address.latitude) : null,
          longitude: offer.company.address?.longitude ? Number(offer.company.address.longitude) : null,
        },
        materialName: offer.material.name,
      }
      if (!materials.supplierPickup!.city) materials.supplierPickup!.city = materials.supplierPickup!.addressLine
    } else if (input.materialId) {
      const material = await prisma.material.findFirst({ where: { id: input.materialId, isActive: true } })
      if (!material) throw badRequest("Unknown material")
      if (!input.quantity || !input.unit) throw badRequest("Enter the quantity and unit")
      materials = { materialId: material.id, quantity: new Prisma.Decimal(input.quantity), unit: input.unit, supplierCompanyId: null, supplierMaterialId: null, unitPrice: null, cost: null, supplierPickup: null, materialName: material.name }
    } else if (needsMaterial) {
      throw badRequest("Choose a material or a supplier offer")
    }
    if (!materials?.supplierPickup && !input.pickup) throw badRequest("Enter where the truck should load")
  }

  // Driving distance and time come from the maps provider, only when both ends have coordinates.
  const pickupPlace = (materials?.supplierPickup ?? input.pickup) as Place | undefined
  const route =
    pickupPlace?.latitude != null && pickupPlace.longitude != null && input.dropoff.latitude != null && input.dropoff.longitude != null
      ? await tryRoute({ lat: pickupPlace.latitude, lng: pickupPlace.longitude }, { lat: input.dropoff.latitude, lng: input.dropoff.longitude })
      : null

  const tipper = input.division === "MATERIALS" && !input.vehicleCategoryId ? await prisma.vehicleCategory.findUnique({ where: { key: "TIPPER" }, select: { id: true } }) : null

  const booking = await prisma.$transaction(async (tx) => {
    const pickup = await createPlace(tx, materials?.supplierPickup ?? (input.pickup as Place))
    const dropoff = await createPlace(tx, input.dropoff)
    const description =
      input.division === "MATERIALS"
        ? (input.cargoDescription ?? (materials ? `${materials.materialName}, ${materials.quantity.toString()} ${UNIT_TEXT[materials.unit]}` : service.name))
        : input.cargoDescription
    const created = await tx.booking.create({
      data: {
        reference: await nextReference(tx),
        division: input.division,
        serviceId: service.id,
        customerId: userId,
        status: "AWAITING_QUOTES",
        pickupLocationId: pickup.id,
        dropoffLocationId: dropoff.id,
        scheduledFor: input.scheduledFor ?? null,
        notes: input.notes ?? null,
        pickupContactPhone: input.pickupContactPhone ?? null,
        dropoffContactPhone: input.dropoffContactPhone ?? null,
        currencyCode: pickupCountryRow.currencyCode,
        estimatedDistanceKm: route ? new Prisma.Decimal(route.distanceKm) : null,
        estimatedDurationMinutes: route?.durationMinutes ?? null,
        cargoDescription: description,
        vehicleCategoryId: input.vehicleCategoryId ?? tipper?.id ?? null,
        ...(input.division === "FREIGHT" ? { weightKg: input.weightKg, volumeM3: input.volumeM3 ?? null, loadType: input.loadType } : {}),
        ...(input.division === "MOVING" ? { loadingHelpers: input.loadingHelpers } : {}),
        ...(materials
          ? {
              materialId: materials.materialId,
              materialQuantity: materials.quantity,
              materialUnit: materials.unit,
              supplierCompanyId: materials.supplierCompanyId,
              supplierMaterialId: materials.supplierMaterialId,
              materialUnitPrice: materials.unitPrice,
              materialCost: materials.cost,
            }
          : {}),
      },
      select: bookingListSelect,
    })
    if (materials?.supplierCompanyId) {
      await notifyCompany(materials.supplierCompanyId, { type: "order.new", title: `New order ${created.reference}`, body: `${description} for delivery to ${input.dropoff.city}.`, data: { bookingId: created.id } }, tx)
    }
    await audit({ actorId: userId, action: "booking.create", entityType: "Booking", entityId: created.id, metadata: { division: input.division, reference: created.reference }, ipAddress: ip }, tx)
    return created
  })
  return booking
}

export async function listCustomerBookings(userId: string, q: z.infer<typeof listBookingsQuery>) {
  return listBookings({ customerId: userId }, q)
}

export async function listBookings(scope: Prisma.BookingWhereInput, q: z.infer<typeof listBookingsQuery>) {
  const where: Prisma.BookingWhereInput = {
    ...scope,
    ...(q.status ? { status: q.status } : {}),
    ...(q.division ? { division: q.division } : {}),
    ...(q.search
      ? { OR: [{ reference: { contains: q.search, mode: "insensitive" } }, { cargoDescription: { contains: q.search, mode: "insensitive" } }, { customer: { fullName: { contains: q.search, mode: "insensitive" } } }] }
      : {}),
  }
  const [items, total] = await Promise.all([
    prisma.booking.findMany({ where, select: { ...bookingListSelect, customer: { select: { fullName: true } } }, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    prisma.booking.count({ where }),
  ])
  return pageResult(items, total, q)
}

/**
 * A booking as seen by a particular user. Customers and admins see every quotation;
 * transporters see only their own and get contact details only once their quote is accepted.
 */
export async function getBooking(userId: string, roles: string[], bookingId: string) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: bookingDetailSelect })
  if (!booking) throw notFound("Booking")
  const isAdmin = (await permissionsForRoles(roles)).has("admin:bookings")
  const isCustomer = booking.customerId === userId
  const memberships = await prisma.companyMember.findMany({ where: { userId }, select: { companyId: true } })
  const myCompanyIds = memberships.map((m) => m.companyId)
  const driver = await prisma.driver.findUnique({ where: { userId }, select: { id: true } })

  const quotations = await prisma.quotation.findMany({
    where: { bookingId, ...(isCustomer || isAdmin ? {} : { companyId: { in: myCompanyIds } }) },
    orderBy: { amount: "asc" },
    select: {
      id: true, amount: true, currencyCode: true, status: true, validUntil: true, message: true, isReturnLoad: true, createdAt: true, companyId: true,
      company: { select: { id: true, legalName: true, tradingName: true, type: true, verificationStatus: true } },
      vehicle: { select: { registrationNumber: true, capacityKg: true, category: { select: { name: true } } } },
    },
  })

  const isSupplier = !!booking.supplierCompanyId && myCompanyIds.includes(booking.supplierCompanyId)
  const isTripCompany = !!booking.trip && myCompanyIds.includes(booking.trip.companyId)
  const isTripDriver = !!booking.trip && !!driver && (await prisma.trip.count({ where: { id: booking.trip.id, driverId: driver.id } })) > 0
  const hasQuoted = quotations.length > 0 && !isCustomer && !isAdmin
  const openForQuotes = booking.status === "AWAITING_QUOTES" || booking.status === "QUOTED"
  const isTransporter = (await permissionsForRoles(roles)).has("quotations:submit")

  if (!isCustomer && !isAdmin && !isSupplier && !isTripCompany && !isTripDriver && !hasQuoted && !(isTransporter && openForQuotes)) throw forbidden("You don't have access to this booking")

  const documents = await prisma.document.findMany({
    where: { OR: [{ bookingId }, ...(booking.trip ? [{ tripId: booking.trip.id }] : [])] },
    orderBy: { createdAt: "asc" },
    select: { id: true, type: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true, uploadedBy: { select: { id: true, fullName: true } } },
  })
  const acceptedMine = quotations.some((q) => q.status === "ACCEPTED" && myCompanyIds.includes(q.companyId))
  const canSeeContacts = isCustomer || isAdmin || isSupplier || isTripCompany || isTripDriver || acceptedMine
  return {
    ...booking,
    customer: canSeeContacts ? booking.customer : { id: booking.customer.id, fullName: booking.customer.fullName.split(" ")[0], phone: null },
    pickupContactPhone: canSeeContacts ? booking.pickupContactPhone : null,
    dropoffContactPhone: canSeeContacts ? booking.dropoffContactPhone : null,
    quotations: quotations.map((q) => ({ ...q, status: effectiveQuotationStatus(q.status, q.validUntil) })),
    documents,
    viewer: { isCustomer, isAdmin, isSupplier, isTransporter: isTripCompany || hasQuoted || (isTransporter && openForQuotes), isDriver: isTripDriver },
  }
}

export async function cancelBooking(userId: string, bookingId: string, reason: string, ip: string | null) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true, customerId: true, status: true, reference: true, supplierCompanyId: true, paidAt: true, quotations: { where: { status: { in: ["PENDING", "ACCEPTED"] } }, select: { companyId: true } } } })
  if (!booking || booking.customerId !== userId) throw notFound("Booking")
  if (!CUSTOMER_CANCELLABLE.includes(booking.status)) throw conflict("A driver has already been assigned. Contact TumaLink support to cancel.")
  await prisma.$transaction(async (tx) => {
    await tx.booking.update({ where: { id: bookingId }, data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: reason } })
    await tx.quotation.updateMany({ where: { bookingId, status: "PENDING" }, data: { status: "REJECTED" } })
    for (const companyId of new Set([...booking.quotations.map((q) => q.companyId), ...(booking.supplierCompanyId ? [booking.supplierCompanyId] : [])])) {
      await notifyCompany(companyId, { type: "booking.cancelled", title: `${booking.reference} was cancelled`, body: `The customer cancelled: ${reason}`, data: { bookingId } }, tx)
    }
    // Bank instructions not yet paid are void; paid bookings go to finance for a refund.
    await tx.payment.updateMany({ where: { bookingId, provider: "BANK_TRANSFER", status: "PENDING" }, data: { status: "CANCELLED", failureReason: "Booking cancelled" } })
    if (booking.paidAt) {
      await notify({ userId, type: "refund.pending", title: `Refund for ${booking.reference} is being processed`, body: "TumaLink finance will return your payment to the account you paid from. You'll be notified when it's sent.", data: { bookingId } }, tx)
    }
    await audit({ actorId: userId, action: "booking.cancel", entityType: "Booking", entityId: bookingId, metadata: { reason, refundDue: !!booking.paidAt }, ipAddress: ip }, tx)
  })
}

/** The customer confirms the goods arrived; the booking is then complete. */
export async function confirmDelivery(userId: string, bookingId: string, ip: string | null) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { customerId: true, status: true, reference: true, trip: { select: { companyId: true } } } })
  if (!booking || booking.customerId !== userId) throw notFound("Booking")
  if (!canTransition(booking.status, "COMPLETED") || booking.status !== "DELIVERED") throw conflict("Only delivered bookings can be confirmed")
  await prisma.$transaction(async (tx) => {
    await tx.booking.update({ where: { id: bookingId }, data: { status: "COMPLETED", completedAt: new Date() } })
    await recordCompletionSplit(tx, bookingId)
    if (booking.trip) await notifyCompany(booking.trip.companyId, { type: "booking.completed", title: `${booking.reference} confirmed`, body: "The customer confirmed the delivery.", data: { bookingId } }, tx)
    await audit({ actorId: userId, action: "booking.complete", entityType: "Booking", entityId: bookingId, ipAddress: ip }, tx)
  })
}


