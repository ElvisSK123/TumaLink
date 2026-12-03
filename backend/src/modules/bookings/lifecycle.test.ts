import { describe, expect, it } from "vitest"
import { bookingReference, bookingStatusForTrip, canTransition, CUSTOMER_CANCELLABLE, effectiveQuotationStatus, nextTripStatus } from "./lifecycle.ts"

describe("booking transitions", () => {
  it("follows the happy path", () => {
    const path = ["AWAITING_QUOTES", "QUOTED", "CONFIRMED", "DRIVER_ASSIGNED", "IN_TRANSIT", "DELIVERED", "COMPLETED"] as const
    for (let i = 1; i < path.length; i++) expect(canTransition(path[i - 1], path[i])).toBe(true)
  })
  it("never skips steps or leaves a final state", () => {
    expect(canTransition("AWAITING_QUOTES", "CONFIRMED")).toBe(false)
    expect(canTransition("CONFIRMED", "DELIVERED")).toBe(false)
    expect(canTransition("COMPLETED", "CANCELLED")).toBe(false)
    expect(canTransition("CANCELLED", "AWAITING_QUOTES")).toBe(false)
  })
  it("stops customer cancellation once a driver is assigned", () => {
    expect(CUSTOMER_CANCELLABLE).toContain("CONFIRMED")
    expect(CUSTOMER_CANCELLABLE).not.toContain("DRIVER_ASSIGNED")
    expect(CUSTOMER_CANCELLABLE).not.toContain("IN_TRANSIT")
  })
})

describe("trip progress", () => {
  it("moves one step at a time and ends at delivery", () => {
    expect(nextTripStatus("SCHEDULED")).toBe("EN_ROUTE_TO_PICKUP")
    expect(nextTripStatus("LOADING")).toBe("IN_TRANSIT")
    expect(nextTripStatus("IN_TRANSIT")).toBe("DELIVERED")
    expect(nextTripStatus("DELIVERED")).toBeNull()
    expect(nextTripStatus("CANCELLED")).toBeNull()
  })
  it("maps trip status onto the booking", () => {
    expect(bookingStatusForTrip("LOADING")).toBe("DRIVER_ASSIGNED")
    expect(bookingStatusForTrip("IN_TRANSIT")).toBe("IN_TRANSIT")
    expect(bookingStatusForTrip("DELIVERED")).toBe("DELIVERED")
  })
})

describe("quotations", () => {
  it("expire after their validity date only while pending", () => {
    const past = new Date(Date.now() - 1000)
    const future = new Date(Date.now() + 60_000)
    expect(effectiveQuotationStatus("PENDING", past)).toBe("EXPIRED")
    expect(effectiveQuotationStatus("PENDING", future)).toBe("PENDING")
    expect(effectiveQuotationStatus("ACCEPTED", past)).toBe("ACCEPTED")
  })
})

describe("booking references", () => {
  it("use Kigali year-month and a zero-padded sequence", () => {
    // 31 Dec 2026 23:30 UTC is already 1 Jan 2027 in Kigali (UTC+2)
    expect(bookingReference(42, new Date("2026-12-31T23:30:00Z"))).toBe("TL-2701-000042")
    expect(bookingReference(1234567n, new Date("2026-06-15T10:00:00Z"))).toBe("TL-2606-1234567")
  })
})
