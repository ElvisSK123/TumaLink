import { Prisma } from "../../generated/prisma/client.ts"
import type { TripStatus } from "../../generated/prisma/client.ts"
import { badRequest, conflict, notFound } from "../../lib/errors.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { bookingListSelect } from "../bookings/booking-select.ts"
import { bookingStatusForTrip, nextTripStatus } from "../bookings/lifecycle.ts"
import { TRANSPORT_TYPES, requireManagedCompany } from "../companies/company-access.ts"
import { notify } from "../notifications/notifications.service.ts"
import { broadcastTripStatus } from "../tracking/tracking.hub.ts"
import { clearTripEta } from "../tracking/tracking.service.ts"

const tripSelect = {
  id: true,
  status: true,
  createdAt: true,
  startedAt: true,
  pickedUpAt: true,
  deliveredAt: true,
  vehicle: { select: { id: true, registrationNumber: true } },
  driver: { select: { id: true, user: { select: { fullName: true, phone: true } } } },
  booking: {
    select: {
      ...bookingListSelect,
      materialQuantity: true,
      materialUnit: true,
      pickupContactPhone: true,
      dropoffContactPhone: true,
      customer: { select: { fullName: true, phone: true } },
      supplierCompany: { select: { legalName: true, tradingName: true, phone: true } },
    },
  },
} as const

/** Bookings this company won that still need a vehicle and driver, plus its trips. */
export async function dispatchBoard(userId: string) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const [awaiting, trips, vehicles, drivers] = await Promise.all([
    prisma.booking.findMany({
      where: { status: "CONFIRMED", quotations: { some: { companyId: company.id, status: "ACCEPTED" } } },
      orderBy: [{ scheduledFor: "asc" }, { confirmedAt: "asc" }],
      select: {
        ...bookingListSelect,
        paidAt: true,
        vehicleCategory: { select: { id: true, name: true } },
        quotations: { where: { companyId: company.id, status: "ACCEPTED" }, select: { vehicleId: true } },
      },
    }),
    prisma.trip.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "desc" }, take: 50, select: tripSelect }),
    prisma.vehicle.findMany({
      where: { companyId: company.id, verificationStatus: "VERIFIED", availability: "AVAILABLE" },
      select: { id: true, registrationNumber: true, categoryId: true, capacityKg: true, assignedDriverId: true, category: { select: { name: true } } },
    }),
    prisma.driver.findMany({ where: { companyId: company.id, verificationStatus: "VERIFIED", status: "AVAILABLE" }, select: { id: true, user: { select: { fullName: true } } } }),
  ])
  return {
    awaitingDispatch: awaiting.filter((b) => b.paidAt),
    awaitingPayment: awaiting.filter((b) => !b.paidAt),
    trips,
    availableVehicles: vehicles,
    availableDrivers: drivers,
  }
}

export async function dispatch(userId: string, bookingId: string, input: { vehicleId: string; driverId: string }, ip: string | null) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, quotations: { some: { companyId: company.id, status: "ACCEPTED" } } },
    select: { id: true, status: true, reference: true, customerId: true, vehicleCategoryId: true, paidAt: true },
  })
  if (!booking) throw notFound("Booking")
  if (booking.status !== "CONFIRMED") throw conflict("This booking has already been dispatched or is no longer active")
  // Pay before dispatch: the truck only moves once the customer's payment is confirmed.
  if (!booking.paidAt) throw conflict("Waiting for the customer's payment. You can dispatch once it's confirmed.")
  const vehicle = await prisma.vehicle.findFirst({ where: { id: input.vehicleId, companyId: company.id } })
  if (!vehicle || vehicle.verificationStatus !== "VERIFIED") throw badRequest("Choose one of your verified vehicles")
  if (vehicle.availability !== "AVAILABLE") throw conflict(`${vehicle.registrationNumber} isn't available right now`)
  if (booking.vehicleCategoryId && vehicle.categoryId !== booking.vehicleCategoryId) throw badRequest("That vehicle isn't the type the customer asked for")
  const driver = await prisma.driver.findFirst({ where: { id: input.driverId, companyId: company.id }, include: { user: { select: { fullName: true, phone: true } } } })
  if (!driver || driver.verificationStatus !== "VERIFIED") throw badRequest("Choose one of your verified drivers")
  if (driver.status !== "AVAILABLE") throw conflict(`${driver.user.fullName} isn't available right now`)

  return prisma.$transaction(async (tx) => {
    // Claim vehicle, driver and booking atomically so two dispatchers can't double-book them.
    const v = await tx.vehicle.updateMany({ where: { id: vehicle.id, availability: "AVAILABLE" }, data: { availability: "ON_TRIP" } })
    const d = await tx.driver.updateMany({ where: { id: driver.id, status: "AVAILABLE" }, data: { status: "ON_TRIP" } })
    const b = await tx.booking.updateMany({ where: { id: booking.id, status: "CONFIRMED" }, data: { status: "DRIVER_ASSIGNED" } })
    if (v.count !== 1 || d.count !== 1 || b.count !== 1) throw conflict("Something changed while dispatching. Refresh and try again.")
    const trip = await tx.trip.create({
      data: { bookingId: booking.id, companyId: company.id, vehicleId: vehicle.id, driverId: driver.id, status: "SCHEDULED", events: { create: { type: "STATUS_CHANGE", status: "SCHEDULED", recordedById: userId, note: `${vehicle.registrationNumber} · ${driver.user.fullName}` } } },
      select: tripSelect,
    })
    await notify({ userId: driver.userId, type: "trip.assigned", title: `New trip ${booking.reference}`, body: `You're driving ${vehicle.registrationNumber}. Open the driver app for pickup details.`, data: { tripId: trip.id } }, tx)
    await notify({ userId: booking.customerId, type: "booking.dispatched", title: `Driver assigned to ${booking.reference}`, body: `${driver.user.fullName} will drive ${vehicle.registrationNumber}.`, data: { bookingId: booking.id } }, tx)
    await audit({ actorId: userId, action: "trip.dispatch", entityType: "Trip", entityId: trip.id, metadata: { bookingId: booking.id, vehicleId: vehicle.id, driverId: driver.id }, ipAddress: ip }, tx)
    return trip
  })
}

export async function driverTrips(userId: string) {
  const driver = await prisma.driver.findUnique({ where: { userId }, select: { id: true } })
  if (!driver) throw notFound("Driver profile")
  const trips = await prisma.trip.findMany({ where: { driverId: driver.id }, orderBy: { createdAt: "desc" }, take: 30, select: { ...tripSelect, events: { where: { type: "STATUS_CHANGE" }, orderBy: { recordedAt: "asc" }, select: { id: true, status: true, note: true, recordedAt: true } } } })
  return { items: trips.map((t) => ({ ...t, nextStatus: nextTripStatus(t.status) })) }
}

const progressNote: Partial<Record<TripStatus, string>> = {
  EN_ROUTE_TO_PICKUP: "Driver is on the way to pick up",
  LOADING: "Driver arrived and is loading",
  IN_TRANSIT: "Loaded and on the way",
  DELIVERED: "Delivered",
}

/** The driver moves the trip one step forward. Delivery frees the vehicle and driver. */
export async function advanceTrip(userId: string, tripId: string, input: { status: TripStatus; note?: string; deliveredQuantity?: string }, ip: string | null) {
  const driver = await prisma.driver.findUnique({ where: { userId }, select: { id: true } })
  if (!driver) throw notFound("Driver profile")
  const trip = await prisma.trip.findFirst({ where: { id: tripId, driverId: driver.id }, include: { booking: { select: { id: true, reference: true, customerId: true, materialQuantity: true } } } })
  if (!trip) throw notFound("Trip")
  const next = nextTripStatus(trip.status)
  if (!next || next !== input.status) throw conflict(next ? `The next step for this trip is "${next.replaceAll("_", " ").toLowerCase()}"` : "This trip is already finished")
  const now = new Date()

  return prisma.$transaction(async (tx) => {
    const updated = await tx.trip.updateMany({
      where: { id: trip.id, status: trip.status },
      data: {
        status: next,
        ...(next === "EN_ROUTE_TO_PICKUP" ? { startedAt: now } : {}),
        ...(next === "IN_TRANSIT" ? { pickedUpAt: now } : {}),
        ...(next === "DELIVERED" ? { deliveredAt: now, deliveredQuantity: input.deliveredQuantity ? new Prisma.Decimal(input.deliveredQuantity) : trip.booking.materialQuantity } : {}),
      },
    })
    if (updated.count !== 1) throw conflict("This trip was updated from another device. Refresh and try again.")
    await tx.trackingEvent.create({ data: { tripId: trip.id, type: "STATUS_CHANGE", status: next, note: input.note ?? progressNote[next] ?? null, recordedById: userId } })
    await tx.booking.update({ where: { id: trip.bookingId }, data: { status: bookingStatusForTrip(next) } })
    if (next === "DELIVERED") {
      await tx.vehicle.update({ where: { id: trip.vehicleId }, data: { availability: "AVAILABLE" } })
      await tx.driver.update({ where: { id: driver.id }, data: { status: "AVAILABLE" } })
    }
    await notify(
      {
        userId: trip.booking.customerId,
        type: `trip.${next.toLowerCase()}`,
        title: next === "DELIVERED" ? `${trip.booking.reference} delivered` : `${trip.booking.reference}: ${progressNote[next]?.toLowerCase()}`,
        body: next === "DELIVERED" ? "Please check the delivery and confirm it in TumaLink." : (input.note ?? progressNote[next] ?? ""),
        data: { bookingId: trip.bookingId },
      },
      tx,
    )
    await audit({ actorId: userId, action: "trip.progress", entityType: "Trip", entityId: trip.id, metadata: { from: trip.status, to: next }, ipAddress: ip }, tx)
    return { id: trip.id, status: next }
  }).then((r) => {
    clearTripEta(trip.id)
    broadcastTripStatus(trip.companyId, { tripId: trip.id, status: next, bookingId: trip.bookingId })
    return r
  })
}
