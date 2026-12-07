/**
 * Live tracking end to end: real HTTP + Socket.IO server, real database, fake maps provider (no network).
 */
import { createServer, type Server as HttpServer } from "node:http"
import type { AddressInfo } from "node:net"
import request from "supertest"
import { addDriver } from "./helpers/add-driver.ts"
import { io as connect, type Socket } from "socket.io-client"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const enabled = Boolean(process.env.TEST_DATABASE_URL)
const tag = `tr${Date.now().toString(36)}`
const email = (who: string) => `${who}.${tag}@test.tumalink.local`
let n = 0
const phone = () => `+25079${String(Date.now()).slice(-5)}${String(++n).padStart(2, "0")}`
const password = "strongpass123"

const KIGALI = { lat: -1.9441, lng: 30.0619 }
const MUSANZE = { lat: -1.4998, lng: 29.6344 }

describe.runIf(enabled)("live tracking (integration)", async () => {
  const { createApp } = await import("../src/app.ts")
  const { createTrackingServer } = await import("../src/modules/tracking/tracking.socket.ts")
  const { setMapsProvider } = await import("../src/modules/maps/maps.service.ts")
  const { prisma } = await import("../src/lib/prisma.ts")

  // Deterministic provider: 95 km / 120 min for any route.
  setMapsProvider({
    name: "fake",
    search: async () => [],
    reverse: async () => null,
    route: async () => ({ distanceKm: 95, durationMinutes: 120, geometry: [[KIGALI.lng, KIGALI.lat], [MUSANZE.lng, MUSANZE.lat]] }),
  })

  const app = createApp()
  let http: HttpServer
  let url = ""
  const sockets: Socket[] = []
  const tokens: Record<string, string> = {}
  let bookingId = ""
  let tripId = ""

  const api = (who: string) => ({
    get: (p: string) => request(app).get(`/api/v1${p}`).set("Authorization", `Bearer ${tokens[who]}`),
    post: (p: string, body?: object) => request(app).post(`/api/v1${p}`).set("Authorization", `Bearer ${tokens[who]}`).send(body ?? {}),
  })
  const socketFor = (who: string) =>
    new Promise<Socket>((resolve, reject) => {
      const s = connect(url, { auth: { token: tokens[who] }, transports: ["websocket"], forceNew: true })
      sockets.push(s)
      s.on("connect", () => resolve(s))
      s.on("connect_error", reject)
    })
  const emit = <T,>(s: Socket, event: string, data: object) => new Promise<T>((resolve) => s.emit(event, data, resolve))

  beforeAll(async () => {
    http = createServer(app)
    createTrackingServer(http)
    await new Promise<void>((r) => http.listen(0, r))
    url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`

    const reg = async (who: string, body: object) => {
      const res = await request(app).post("/api/v1/auth/register").send({ password, phone: phone(), email: email(who), ...body })
      expect(res.status, JSON.stringify(res.body)).toBe(201)
      tokens[who] = res.body.accessToken
      return res.body
    }
    await reg("customer", { accountType: "CUSTOMER", fullName: "Track Customer" })
    await reg("stranger", { accountType: "CUSTOMER", fullName: "Track Stranger" })
    const co = await reg("company", { accountType: "TRANSPORT_COMPANY", fullName: "Track Manager", company: { legalName: `Track Haulage ${tag}`, registrationNumber: `T${tag}`, phone: phone(), city: "Kigali" } })
    const added = await addDriver(app, tokens.company, { fullName: "Track Driver", email: email("driver"), phone: phone(), licenceNumber: `TL${tag}` })
    tokens.driver = added.accessToken
    const dr = { user: { driver: { id: added.driverId } } }

    const ref = await request(app).get("/api/v1/reference")
    const heavy = ref.body.vehicleCategories.find((c: { key: string }) => c.key === "HEAVY_CARGO")
    const v = await api("company").post("/vehicles", { categoryId: heavy.id, registrationNumber: `RT ${tag.slice(-4).toUpperCase()}`, make: "Isuzu", model: "FVZ", manufactureYear: 2020, capacityKg: 15000 })
    await prisma.company.update({ where: { id: co.user.companies[0].id }, data: { verificationStatus: "VERIFIED" } })
    await prisma.vehicle.update({ where: { id: v.body.vehicle.id }, data: { verificationStatus: "VERIFIED" } })
    await prisma.driver.update({ where: { id: dr.user.driver.id }, data: { verificationStatus: "VERIFIED", status: "AVAILABLE" } })

    const b = await api("customer").post("/bookings", {
      division: "FREIGHT", serviceKey: "FREIGHT_FTL",
      pickup: { addressLine: "Magerwa", city: "Kigali", latitude: KIGALI.lat, longitude: KIGALI.lng },
      dropoff: { addressLine: "Market", city: "Musanze", latitude: MUSANZE.lat, longitude: MUSANZE.lng },
      cargoDescription: "Cement", weightKg: 8000, loadType: "FULL_TRUCKLOAD", vehicleCategoryId: heavy.id,
    })
    expect(b.status, JSON.stringify(b.body)).toBe(201)
    bookingId = b.body.booking.id
    const q = await api("company").post("/quotations", { bookingId, amount: "300000", validUntil: new Date(Date.now() + 86_400_000).toISOString() })
    await api("customer").post(`/bookings/${bookingId}/quotations/${q.body.quotation.id}/accept`)
    await prisma.booking.update({ where: { id: bookingId }, data: { paidAt: new Date() } })
    const t = await api("company").post("/trips/dispatch", { bookingId, vehicleId: v.body.vehicle.id, driverId: dr.user.driver.id })
    expect(t.status, JSON.stringify(t.body)).toBe(201)
    tripId = t.body.trip.id
  })

  afterAll(async () => {
    for (const s of sockets) s.disconnect()
    await new Promise((r) => http?.close(r))
    setMapsProvider(null)
    const users = (await prisma.user.findMany({ where: { email: { endsWith: `${tag}@test.tumalink.local` } }, select: { id: true } })).map((u) => u.id)
    const companies = (await prisma.companyMember.findMany({ where: { userId: { in: users } }, select: { companyId: true } })).map((c) => c.companyId)
    await prisma.trip.deleteMany({ where: { companyId: { in: companies } } })
    await prisma.booking.deleteMany({ where: { customerId: { in: users } } })
    await prisma.vehicle.deleteMany({ where: { companyId: { in: companies } } })
    await prisma.company.deleteMany({ where: { id: { in: companies } } })
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } })
    await prisma.user.deleteMany({ where: { id: { in: users } } })
    await prisma.$disconnect()
  })

  it("stores the provider's driving distance and time on the booking", async () => {
    const b = await api("customer").get(`/bookings/${bookingId}`)
    expect(b.body.booking.estimatedDistanceKm).toBe("95")
    expect(b.body.booking.estimatedDurationMinutes).toBe(120)
    expect(Number(b.body.booking.pickupLocation.latitude)).toBeCloseTo(KIGALI.lat, 4)
  })

  it("rejects sockets without a valid token", async () => {
    const s = connect(url, { auth: { token: "nope" }, transports: ["websocket"], forceNew: true })
    sockets.push(s)
    const err = await new Promise<Error>((resolve) => s.on("connect_error", resolve))
    expect(err.message).toBe("UNAUTHENTICATED")
  })

  it("only lets people involved in the trip watch it", async () => {
    const stranger = await socketFor("stranger")
    expect(await emit<{ ok: boolean }>(stranger, "trip:watch", { tripId })).toEqual({ ok: false, error: "You can't follow this trip" })
    const customer = await socketFor("customer")
    expect(await emit<{ ok: boolean }>(customer, "trip:watch", { tripId })).toEqual({ ok: true })
    expect((await api("stranger").get(`/trips/${tripId}/track`)).status).toBe(403)
  })

  it("refuses location before the trip starts, then streams it live with an ETA", async () => {
    const driver = await socketFor("driver")
    const early = await emit<{ ok: boolean; error?: string }>(driver, "location:update", { tripId, ...KIGALI })
    expect(early.ok).toBe(false)

    await api("driver").post(`/trips/${tripId}/progress`, { status: "EN_ROUTE_TO_PICKUP" })
    // The socket accepts at most one position per second.
    await new Promise((r) => setTimeout(r, 1100))

    const customer = await socketFor("customer")
    await emit(customer, "trip:watch", { tripId })
    const fleet = await socketFor("company")
    expect(await emit<{ ok: boolean }>(fleet, "fleet:watch", {})).toEqual({ ok: true })

    const received = new Promise<Record<string, unknown>>((resolve) => customer.once("trip:location", resolve))
    const fleetReceived = new Promise<Record<string, unknown>>((resolve) => fleet.once("trip:location", resolve))
    const ack = await emit<{ ok: boolean; data: { stored: boolean } }>(driver, "location:update", { tripId, lat: -1.9, lng: 30.0, speedKph: 42, heading: 300 })
    expect(ack.ok).toBe(true)
    expect(ack.data.stored).toBe(true)

    const live = await received
    expect(live).toMatchObject({ tripId, lat: -1.9, lng: 30.0, speedKph: 42, status: "EN_ROUTE_TO_PICKUP" })
    expect(live.eta).toEqual({ minutes: 120, distanceKm: 95, target: "pickup" })
    expect((await fleetReceived).tripId).toBe(tripId)
  })

  it("only the assigned driver can send positions", async () => {
    const res = await api("company").post(`/trips/${tripId}/location`, { lat: -1.9, lng: 30 })
    expect(res.status).toBe(403)
  })

  it("serves the recorded path and the fleet view", async () => {
    const track = await api("customer").get(`/trips/${tripId}/track`)
    expect(track.status).toBe(200)
    expect(track.body.live).toBe(true)
    expect(track.body.path).toHaveLength(1)
    expect(track.body.latest).toMatchObject({ lat: -1.9, lng: 30 })
    const fleet = await api("company").get("/trips/fleet/live")
    expect(fleet.body.items[0]).toMatchObject({ id: tripId, latest: { lat: -1.9, lng: 30 } })
  })

  it("stops accepting positions once delivered", async () => {
    for (const status of ["LOADING", "IN_TRANSIT", "DELIVERED"]) await api("driver").post(`/trips/${tripId}/progress`, { status })
    const res = await api("driver").post(`/trips/${tripId}/location`, { lat: MUSANZE.lat, lng: MUSANZE.lng })
    expect(res.status).toBe(409)
    expect((await api("customer").get(`/trips/${tripId}/track`)).body.live).toBe(false)
  })
})
