/**
 * Full booking life-cycle against a real database: request → quotation → acceptance → dispatch → delivery.
 * Runs when TEST_DATABASE_URL is set (migrated + seeded).
 */
import request from "supertest"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const enabled = Boolean(process.env.TEST_DATABASE_URL)
const tag = `bf${Date.now().toString(36)}`
const email = (who: string) => `${who}.${tag}@test.tumalink.local`
let phoneSeq = 0
const phone = () => `+25078${String(Date.now()).slice(-5)}${String(++phoneSeq).padStart(2, "0")}`
const password = "strongpass123"
const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

describe.runIf(enabled)("booking life-cycle (integration)", async () => {
  const { createApp } = await import("../src/app.ts")
  const { prisma } = await import("../src/lib/prisma.ts")
  const app = createApp()
  const api = (token: string) => ({
    get: (p: string) => request(app).get(`/api/v1${p}`).set("Authorization", `Bearer ${token}`),
    post: (p: string, body?: object) => request(app).post(`/api/v1${p}`).set("Authorization", `Bearer ${token}`).send(body ?? {}),
  })
  const register = async (body: object) => {
    const res = await request(app).post("/api/v1/auth/register").send({ password, phone: phone(), ...body })
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    return res.body as { accessToken: string; user: { id: string; companies: { id: string }[]; driver: { id: string } | null } }
  }

  let customer = ""
  let company = ""
  let rival = ""
  let driver = ""
  let companyId = ""
  let vehicleId = ""
  let driverId = ""
  let bookingId = ""
  let quoteId = ""
  let rivalQuoteId = ""

  beforeAll(async () => {
    const ref = await request(app).get("/api/v1/reference")
    const heavy = ref.body.vehicleCategories.find((c: { key: string }) => c.key === "HEAVY_CARGO")

    customer = (await register({ accountType: "CUSTOMER", fullName: "Flow Customer", email: email("customer") })).accessToken
    const c = await register({ accountType: "TRANSPORT_COMPANY", fullName: "Flow Manager", email: email("company"), company: { legalName: `Flow Haulage ${tag}`, registrationNumber: `F${tag}`, phone: phone(), city: "Kigali" } })
    company = c.accessToken
    companyId = c.user.companies[0].id
    const r = await register({ accountType: "TRANSPORT_COMPANY", fullName: "Rival Manager", email: email("rival"), company: { legalName: `Rival Haulage ${tag}`, registrationNumber: `R${tag}`, phone: phone(), city: "Huye" } })
    rival = r.accessToken
    const d = await register({ accountType: "DRIVER", fullName: "Flow Driver", email: email("driver"), driver: { licenceNumber: `L${tag}`, licenceCategories: ["C"], licenceExpiresAt: future(800) } })
    driver = d.accessToken
    driverId = d.user.driver!.id

    const v = await api(company).post("/vehicles", { categoryId: heavy.id, registrationNumber: `RF ${tag.slice(-4).toUpperCase()}`, make: "Isuzu", model: "FVZ", manufactureYear: 2020, capacityKg: 15000 })
    expect(v.status).toBe(201)
    vehicleId = v.body.vehicle.id
    const rv = await api(rival).post("/vehicles", { categoryId: heavy.id, registrationNumber: `RR ${tag.slice(-4).toUpperCase()}`, make: "Fuso", model: "FJ", manufactureYear: 2018, capacityKg: 12000 })
    expect(rv.status).toBe(201)
    expect((await api(company).post("/drivers/link", { email: email("driver") })).status).toBe(201)

    // Verification is an admin decision; the tests set it directly.
    const rivalCompanyId = (await api(rival).get("/companies/mine")).body.items[0].id
    await prisma.company.updateMany({ where: { id: { in: [companyId] } }, data: { verificationStatus: "VERIFIED" } })
    await prisma.vehicle.updateMany({ where: { id: { in: [vehicleId, rv.body.vehicle.id] } }, data: { verificationStatus: "VERIFIED" } })
    await prisma.driver.update({ where: { id: driverId }, data: { verificationStatus: "VERIFIED" } })
    await request(app).patch("/api/v1/drivers/me/status").set("Authorization", `Bearer ${driver}`).send({ status: "AVAILABLE" }).expect(200)
    // The rival company stays unverified for now, to test that unverified businesses can't quote.
    expect(rivalCompanyId).toBeTruthy()
  })

  afterAll(async () => {
    const users = await prisma.user.findMany({ where: { email: { endsWith: `${tag}@test.tumalink.local` } }, select: { id: true } })
    const userIds = users.map((u) => u.id)
    const companies = await prisma.companyMember.findMany({ where: { userId: { in: userIds } }, select: { companyId: true } })
    const companyIds = companies.map((c) => c.companyId)
    const bookings = await prisma.booking.findMany({ where: { customerId: { in: userIds } }, select: { id: true } })
    const bookingIds = bookings.map((b) => b.id)
    await prisma.ledgerEntry.deleteMany({ where: { bookingId: { in: bookingIds } } })
    await prisma.trip.deleteMany({ where: { bookingId: { in: bookingIds } } })
    await prisma.booking.deleteMany({ where: { id: { in: bookingIds } } })
    await prisma.vehicle.deleteMany({ where: { companyId: { in: companyIds } } })
    await prisma.company.deleteMany({ where: { id: { in: companyIds } } })
    await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await prisma.$disconnect()
  })

  it("a customer requests freight transport", async () => {
    const ref = await request(app).get("/api/v1/reference")
    const heavy = ref.body.vehicleCategories.find((c: { key: string }) => c.key === "HEAVY_CARGO")
    const res = await api(customer).post("/bookings", {
      division: "FREIGHT",
      serviceKey: "FREIGHT_FTL",
      pickup: { addressLine: "Magerwa depot", city: "Kigali" },
      dropoff: { addressLine: "Main market", city: "Rubavu" },
      cargoDescription: "Bagged cement, 200 bags",
      weightKg: 10000,
      loadType: "FULL_TRUCKLOAD",
      vehicleCategoryId: heavy.id,
      scheduledFor: future(2),
      pickupContactPhone: "+250788111222",
    })
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    expect(res.body.booking.status).toBe("AWAITING_QUOTES")
    expect(res.body.booking.reference).toMatch(/^TL-\d{4}-\d{6,}$/)
    bookingId = res.body.booking.id
  })

  it("rejects cross-border trips without the cross-border service", async () => {
    const ref = await request(app).get("/api/v1/reference")
    const heavy = ref.body.vehicleCategories.find((c: { key: string }) => c.key === "HEAVY_CARGO")
    const res = await api(customer).post("/bookings", {
      division: "FREIGHT", serviceKey: "FREIGHT_FTL", pickup: { addressLine: "Depot", city: "Kigali" }, dropoff: { addressLine: "Owino", city: "Kampala", countryCode: "UG" },
      cargoDescription: "Coffee", weightKg: 5000, loadType: "FULL_TRUCKLOAD", vehicleCategoryId: heavy.id,
    })
    expect(res.status).toBe(400)
  })

  it("shows the request to matching transporters without the customer's contact details", async () => {
    const open = await api(company).get("/quotations/requests")
    expect(open.status).toBe(200)
    expect(open.body.items.map((b: { id: string }) => b.id)).toContain(bookingId)
    const detail = await api(company).get(`/bookings/${bookingId}`)
    expect(detail.status).toBe(200)
    expect(detail.body.booking.pickupContactPhone).toBeNull()
    expect(detail.body.booking.customer.phone).toBeNull()
  })

  it("only lets verified businesses quote", async () => {
    const res = await api(rival).post("/quotations", { bookingId, amount: "300000", validUntil: future(3) })
    expect(res.status).toBe(403)
  })

  it("collects quotations and moves the booking to QUOTED", async () => {
    const res = await api(company).post("/quotations", { bookingId, amount: "450000", validUntil: future(3), vehicleId, message: "Can load tomorrow morning" })
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    quoteId = res.body.quotation.id
    expect((await api(company).post("/quotations", { bookingId, amount: "440000", validUntil: future(3) })).status).toBe(409)

    await prisma.company.updateMany({ where: { legalName: `Rival Haulage ${tag}` }, data: { verificationStatus: "VERIFIED" } })
    const rq = await api(rival).post("/quotations", { bookingId, amount: "520000", validUntil: future(3) })
    expect(rq.status).toBe(201)
    rivalQuoteId = rq.body.quotation.id

    const detail = await api(customer).get(`/bookings/${bookingId}`)
    expect(detail.body.booking.status).toBe("QUOTED")
    expect(detail.body.booking.quotations).toHaveLength(2)
    // A transporter only ever sees its own quotation
    expect((await api(rival).get(`/bookings/${bookingId}`)).body.booking.quotations).toHaveLength(1)
  })

  it("accepts one quotation, computes commission and declines the rest", async () => {
    expect((await api(company).post(`/bookings/${bookingId}/quotations/${quoteId}/accept`)).status).toBe(403)
    const res = await api(customer).post(`/bookings/${bookingId}/quotations/${quoteId}/accept`)
    expect(res.status, JSON.stringify(res.body)).toBe(200)
    expect(res.body.agreedPrice).toBe("450000")
    expect(res.body.commissionAmount).toBe("36000") // 8% freight launch rate
    expect((await api(customer).post(`/bookings/${bookingId}/quotations/${rivalQuoteId}/accept`)).status).toBe(409)
    const detail = await api(customer).get(`/bookings/${bookingId}`)
    expect(detail.body.booking.status).toBe("CONFIRMED")
    const statuses = Object.fromEntries(detail.body.booking.quotations.map((q: { id: string; status: string }) => [q.id, q.status]))
    expect(statuses[quoteId]).toBe("ACCEPTED")
    expect(statuses[rivalQuoteId]).toBe("REJECTED")
    // The winner now sees contact details; the rival loses access to them
    expect((await api(company).get(`/bookings/${bookingId}`)).body.booking.pickupContactPhone).toBe("+250788111222")
  })

  it("dispatches a vehicle and driver once paid", async () => {
    expect((await api(company).post("/trips/dispatch", { bookingId, vehicleId, driverId })).status).toBe(409) // unpaid
    await prisma.booking.update({ where: { id: bookingId }, data: { paidAt: new Date() } })
    expect((await api(rival).post("/trips/dispatch", { bookingId, vehicleId, driverId })).status).toBe(404)
    const res = await api(company).post("/trips/dispatch", { bookingId, vehicleId, driverId })
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    expect(res.body.trip.status).toBe("SCHEDULED")
    expect((await api(company).post("/trips/dispatch", { bookingId, vehicleId, driverId })).status).toBe(409)
    expect((await api(customer).post(`/bookings/${bookingId}/cancel`, { reason: "Changed my mind" })).status).toBe(409)
  })

  it("lets the driver move the trip forward one step at a time", async () => {
    const mine = await api(driver).get("/trips/mine")
    const trip = mine.body.items[0]
    expect(trip.nextStatus).toBe("EN_ROUTE_TO_PICKUP")
    expect((await api(driver).post(`/trips/${trip.id}/progress`, { status: "DELIVERED" })).status).toBe(409)
    for (const status of ["EN_ROUTE_TO_PICKUP", "LOADING", "IN_TRANSIT", "DELIVERED"]) {
      const r = await api(driver).post(`/trips/${trip.id}/progress`, { status })
      expect(r.status, `${status}: ${JSON.stringify(r.body)}`).toBe(200)
    }
    const detail = await api(customer).get(`/bookings/${bookingId}`)
    expect(detail.body.booking.status).toBe("DELIVERED")
    expect(detail.body.booking.trip.events.map((e: { status: string }) => e.status)).toEqual(["SCHEDULED", "EN_ROUTE_TO_PICKUP", "LOADING", "IN_TRANSIT", "DELIVERED"])
    // Vehicle and driver are free again
    const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } })
    expect(vehicle?.availability).toBe("AVAILABLE")
  })

  it("completes when the customer confirms delivery", async () => {
    expect((await api(customer).post(`/bookings/${bookingId}/confirm-delivery`)).status).toBe(204)
    const dash = await api(customer).get("/dashboards/customer")
    expect(dash.body.counts.completed).toBe(1)
    const transport = await api(company).get("/dashboards/transport")
    expect(transport.body.completedTrips).toBe(1)
  })
})
