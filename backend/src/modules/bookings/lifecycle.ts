/**
 * Booking and trip life-cycle rules. Pure functions — no database access — so they're easy to test
 * and every module (bookings, quotations, trips) applies the same rules.
 *
 *  Booking:  AWAITING_QUOTES → QUOTED → CONFIRMED → DRIVER_ASSIGNED → IN_TRANSIT → DELIVERED → COMPLETED
 *            (CANCELLED from any state before a driver is assigned; DISPUTED is added with disputes)
 *  Trip:     SCHEDULED → EN_ROUTE_TO_PICKUP → LOADING → IN_TRANSIT → DELIVERED
 */
import type { BookingStatus, QuotationStatus, TripStatus } from "../../generated/prisma/client.ts"

export const BOOKING_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ["AWAITING_QUOTES", "CANCELLED"],
  AWAITING_QUOTES: ["QUOTED", "CANCELLED"],
  QUOTED: ["CONFIRMED", "AWAITING_QUOTES", "CANCELLED"],
  CONFIRMED: ["DRIVER_ASSIGNED", "CANCELLED"],
  DRIVER_ASSIGNED: ["IN_TRANSIT", "DISPUTED"],
  IN_TRANSIT: ["DELIVERED", "DISPUTED"],
  DELIVERED: ["COMPLETED", "DISPUTED"],
  COMPLETED: [],
  CANCELLED: [],
  DISPUTED: ["COMPLETED", "CANCELLED"],
}

export const canTransition = (from: BookingStatus, to: BookingStatus) => from === to || BOOKING_TRANSITIONS[from].includes(to)

/** Customers can cancel until a driver has been assigned. */
export const CUSTOMER_CANCELLABLE: BookingStatus[] = ["PENDING", "AWAITING_QUOTES", "QUOTED", "CONFIRMED"]

/** Bookings that transporters may still quote on. */
export const QUOTABLE: BookingStatus[] = ["AWAITING_QUOTES", "QUOTED"]

export const TRIP_SEQUENCE: TripStatus[] = ["SCHEDULED", "EN_ROUTE_TO_PICKUP", "LOADING", "IN_TRANSIT", "DELIVERED"]

/** The only status a driver may move a trip to next, or null when the trip is finished. */
export function nextTripStatus(current: TripStatus): TripStatus | null {
  const i = TRIP_SEQUENCE.indexOf(current)
  return i === -1 || i === TRIP_SEQUENCE.length - 1 ? null : TRIP_SEQUENCE[i + 1]
}

/** What the customer sees on the booking while the trip progresses. */
export function bookingStatusForTrip(trip: TripStatus): BookingStatus {
  switch (trip) {
    case "IN_TRANSIT":
      return "IN_TRANSIT"
    case "DELIVERED":
      return "DELIVERED"
    case "CANCELLED":
      return "CANCELLED"
    default:
      return "DRIVER_ASSIGNED"
  }
}

/** A pending quotation past its validity date is treated as expired, even before a job marks it. */
export function effectiveQuotationStatus(status: QuotationStatus, validUntil: Date, now = new Date()): QuotationStatus {
  return status === "PENDING" && validUntil.getTime() < now.getTime() ? "EXPIRED" : status
}

/** TL-YYMM-000123 — year and month in Kigali time, so references match local paperwork. */
export function bookingReference(sequence: number | bigint, at: Date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kigali", year: "2-digit", month: "2-digit" }).formatToParts(at)
  const yy = parts.find((p) => p.type === "year")!.value
  const mm = parts.find((p) => p.type === "month")!.value
  return `TL-${yy}${mm}-${String(sequence).padStart(6, "0")}`
}
