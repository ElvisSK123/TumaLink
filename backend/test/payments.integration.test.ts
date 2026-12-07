/**
 * Money flow end to end against a real database, with a fake MoMo provider we control:
 * pay before dispatch → provider confirmation → split on delivery → payout; bank transfer; refund.
 */
import request from "supertest"
import { addDriver } from "./helpers/add-driver.ts"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { CollectionStatus, MobileMoneyProvider } from "../src/modules/payments/providers/types.ts"

const enabled = Boolean(process.env.TEST_DATABASE_URL)
const tag = `pay${Date.now().toString(36)}`
const email = (who: string) => `${who}.${tag}@test.tumalink.local`
let n = 0
const phone = () => `+25073${String(Date.now()).slice(-5)}${String(++n).padStart(2, "0")}`
const password = "strongpass123"
const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

/** Fake MoMo: remembers requests; tests decide what MTN would answer. */
class FakeMomo implements MobileMoneyProvider {
  readonly key = "MTN_MOMO" as const
  readonly label = "MTN Mobile Money"
  readonly isSandbox = true
  requests: { requestId: string; amount: string; phone: string }[] = []
  answers = new Map<string, CollectionStatus>()
  async requestPayment(req: { requestId: string; amount: string; phone: string }) {
    this.requests.push(req)
  }
  async getStatus(requestId: string) {
    return this.answers.get(requestId) ?? { status: "PENDING" as const }
  }
}

describe.runIf(enabled)("payments (integration)", async () => {
  const { createApp } = await import("../src/app.ts")
  const { setMobileMoneyProviders, setBankDetails, setTestPayments } = await import("../src/modules/payments/providers/registry.ts")
  const { prisma } = await import("../src/lib/prisma.ts")
  const momo = new FakeMomo()
  setMobileMoneyProviders({ MTN_MOMO: momo, AIRTEL_MONEY: null })
  setBankDetails({ bankName: "Test Bank", accountName: "TumaLink Test", accountNumber: "000-TEST", swift: null })
  setTestPayments(false)

  const app = createApp()
  const tokens: Record<string, string> = {}
  const api = (who: string) => ({
    get: (p: string) => request(app).get(`/api/v1${p}`).set("Authorization", `Bearer ${tokens[who]}`),
    post: (p: string, body?: object) => request(app).post(`/api/v1${p}`).set("Authorization", `Bearer ${tokens[who]}`).send(body ?? {}),
  })
  let companyId = ""
  let vehicleId = ""
  let driverId = ""
  let heavyId = ""

  const newConfirmedBooking = async (price: string) => {
    const b = await api("customer").post("/bookings", {
      division: "FREIGHT", serviceKey: "FREIGHT_FTL", pickup: { addressLine: "Depot", city: "Kigali" }, dropoff: { addressLine: "Market", city: "Huye" },
      cargoDescription: "Maize flour", weightKg: 6000, loadType: "FULL_TRUCKLOAD", vehicleCategoryId: heavyId,
    })
    expect(b.status, JSON.stringify(b.body)).toBe(201)
    const q = await api("company").post("/quotations", { bookingId: b.body.booking.id, amount: price, validUntil: future(2) })
    expect(q.status, JSON.stringify(q.body)).toBe(201)
    expect((await api("customer").post(`/bookings/${b.body.booking.id}/quotations/${q.body.quotation.id}/accept`)).status).toBe(200)
    return b.body.booking.id as string
  }

  beforeAll(async () => {
    const reg = async (who: string, body: object) => {
      const res = await request(app).post("/api/v1/auth/register").send({ password, phone: phone(), email: email(who), ...body })
      expect(res.status, JSON.stringify(res.body)).toBe(201)
      tokens[who] = res.body.accessToken
      return res.body
    }
    await reg("customer", { accountType: "CUSTOMER", fullName: "Pay Customer" })
    const co = await reg("company", { accountType: "TRANSPORT_COMPANY", fullName: "Pay Manager", company: { legalName: `Pay Haulage ${tag}`, registrationNumber: `P${tag}`, phone: phone(), city: "Kigali" } })
    companyId = co.user.companies[0].id
    const dr = await addDriver(app, tokens.company, { fullName: "Pay Driver", email: email("driver"), phone: phone(), licenceNumber: `PL${tag}` })
    tokens.driver = dr.accessToken
    driverId = dr.driverId
    const admin = await reg("admin", { accountType: "CUSTOMER", fullName: "Pay Finance" })
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "PLATFORM_ADMIN" } })
    await prisma.userRole.create({ data: { userId: admin.user.id, roleId: role.id } })
    tokens.admin = (await request(app).post("/api/v1/auth/login").send({ email: email("admin"), password })).body.accessToken

    const ref = await request(app).get("/api/v1/reference")
    heavyId = ref.body.vehicleCategories.find((c: { key: string }) => c.key === "HEAVY_CARGO").id
    const v = await api("company").post("/vehicles", { categoryId: heavyId, registrationNumber: `RP ${tag.slice(-4).toUpperCase()}`, make: "Isuzu", model: "FVZ", manufactureYear: 2020, capacityKg: 15000 })
    vehicleId = v.body.vehicle.id
    await prisma.company.update({ where: { id: companyId }, data: { verificationStatus: "VERIFIED" } })
    await prisma.vehicle.update({ where: { id: vehicleId }, data: { verificationStatus: "VERIFIED" } })
    await prisma.driver.update({ where: { id: driverId }, data: { verificationStatus: "VERIFIED", status: "AVAILABLE" } })
  })

  afterAll(async () => {
    setMobileMoneyProviders(null)
    setBankDetails(undefined)
    setTestPayments(undefined)
    const users = (await prisma.user.findMany({ where: { email: { endsWith: `${tag}@test.tumalink.local` } }, select: { id: true } })).map((u) => u.id)
    const bookings = (await prisma.booking.findMany({ where: { customerId: { in: users } }, select: { id: true } })).map((b) => b.id)
    await prisma.ledgerEntry.deleteMany({ where: { OR: [{ bookingId: { in: bookings } }, { companyId }] } })
    await prisma.payment.deleteMany({ where: { bookingId: { in: bookings } } })
    await prisma.trip.deleteMany({ where: { bookingId: { in: bookings } } })
    await prisma.booking.deleteMany({ where: { id: { in: bookings } } })
    await prisma.vehicle.deleteMany({ where: { companyId } })
    await prisma.company.deleteMany({ where: { id: companyId } })
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } })
    await prisma.user.deleteMany({ where: { id: { in: users } } })
    await prisma.$disconnect()
  })

  let bookingId = ""
  let paymentId = ""

  it("won't dispatch an unpaid booking", async () => {
    bookingId = await newConfirmedBooking("300000")
    const board = await api("company").get("/trips/dispatch")
    expect(board.body.awaitingPayment.map((b: { id: string }) => b.id)).toContain(bookingId)
    expect(board.body.awaitingDispatch.map((b: { id: string }) => b.id)).not.toContain(bookingId)
    const res = await api("company").post("/trips/dispatch", { bookingId, vehicleId, driverId })
    expect(res.status).toBe(409)
    expect(res.body.error.message).toMatch(/payment/i)
  })

  it("offers only configured methods and the exact amount due", async () => {
    const res = await api("customer").get(`/payments/options?bookingId=${bookingId}`)
    expect(res.status).toBe(200)
    expect(res.body.amountDue).toBe("300000")
    expect(res.body.payable).toBe(true)
    expect(res.body.methods.map((m: { method: string }) => m.method)).toEqual(["MTN_MOMO", "BANK_TRANSFER"])
    expect((await api("company").get(`/payments/options?bookingId=${bookingId}`)).status).toBe(403)
  })

  it("asks MoMo to charge the customer and waits for MTN's confirmation", async () => {
    const res = await api("customer").post("/payments", { bookingId, method: "MTN_MOMO", phone: "+250788123456" })
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    expect(res.body.payment.status).toBe("PENDING")
    expect(res.body.payment.reference).toMatch(/^TLP-\d{4}-\d{6,}$/)
    expect(res.body.payment.payerAccount).toBe("+25078•••456")
    paymentId = res.body.payment.id
    expect(momo.requests.at(-1)).toMatchObject({ amount: "300000", phone: "+250788123456" })

    // A second attempt while one is waiting is refused.
    expect((await api("customer").post("/payments", { bookingId, method: "MTN_MOMO", phone: "+250788123456" })).status).toBe(409)
    // Still pending at MTN → still unpaid.
    expect((await api("customer").get(`/payments/${paymentId}?refresh=1`)).body.payment.status).toBe("PENDING")
  })

  it("ignores a forged callback: only MTN's own status counts", async () => {
    const forged = await request(app).post("/api/v1/payments/callbacks/mtn").set("X-Reference-Id", momo.requests.at(-1)!.requestId).send({ status: "SUCCESSFUL", financialTransactionId: "FAKE" })
    expect(forged.status).toBe(200)
    const p = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })
    expect(p.status).toBe("PENDING")
  })

  it("marks the booking paid once MTN confirms, records the money and unlocks dispatch", async () => {
    momo.answers.set(momo.requests.at(-1)!.requestId, { status: "SUCCEEDED", providerTransactionId: "MTN-TX-1" })
    await request(app).put("/api/v1/payments/callbacks/mtn").set("X-Reference-Id", momo.requests.at(-1)!.requestId).send({})
    const res = await api("customer").get(`/payments/${paymentId}`)
    expect(res.body.payment).toMatchObject({ status: "SUCCEEDED", providerTransactionId: "MTN-TX-1" })
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })
    expect(booking.paidAt).not.toBeNull()
    const ledger = await prisma.ledgerEntry.findMany({ where: { bookingId } })
    expect(ledger.map((l) => [l.type, l.amount.toString()])).toEqual([["CUSTOMER_PAYMENT", "300000"]])
    // Running the confirmation twice doesn't double-count.
    await request(app).put("/api/v1/payments/callbacks/mtn").set("X-Reference-Id", momo.requests.at(-1)!.requestId).send({})
    expect(await prisma.ledgerEntry.count({ where: { bookingId } })).toBe(1)
    expect((await api("company").post("/trips/dispatch", { bookingId, vehicleId, driverId })).status).toBe(201)
  })

  it("splits the money when the customer confirms delivery", async () => {
    const trip = (await api("driver").get("/trips/mine")).body.items[0]
    for (const status of ["EN_ROUTE_TO_PICKUP", "LOADING", "IN_TRANSIT", "DELIVERED"]) expect((await api("driver").post(`/trips/${trip.id}/progress`, { status })).status).toBe(200)
    expect((await api("customer").post(`/bookings/${bookingId}/confirm-delivery`)).status).toBe(204)
    const ledger = Object.fromEntries((await prisma.ledgerEntry.findMany({ where: { bookingId } })).map((l) => [l.type, l.amount.toString()]))
    expect(ledger).toEqual({ CUSTOMER_PAYMENT: "300000", PLATFORM_COMMISSION: "24000", TRANSPORTER_EARNING: "276000" }) // 8% freight
    const earnings = await api("company").get("/payments/earnings")
    expect(earnings.body).toMatchObject({ earned: "276000", paidOut: "0", balance: "276000" })
  })

  it("records payouts but never more than is owed", async () => {
    expect((await api("admin").post("/admin/finance/payouts", { companyId, amount: "300000", method: "MTN_MOMO", externalReference: "PO-1" })).status).toBe(400)
    expect((await api("company").post("/admin/finance/payouts", { companyId, amount: "1000", method: "MTN_MOMO", externalReference: "PO-1" })).status).toBe(403)
    expect((await api("admin").post("/admin/finance/payouts", { companyId, amount: "276000", method: "MTN_MOMO", externalReference: "PO-1" })).status).toBe(201)
    expect((await api("company").get("/payments/earnings")).body.balance).toBe("0")
    const summary = await api("admin").get("/admin/finance/summary")
    expect(Number(summary.body.platformRevenue)).toBeGreaterThanOrEqual(24000)
  })

  it("bank transfer: finance confirms only the exact amount", async () => {
    const id = await newConfirmedBooking("150000")
    const start = await api("customer").post("/payments", { bookingId: id, method: "BANK_TRANSFER" })
    expect(start.status).toBe(201)
    expect(start.body.bank).toMatchObject({ bankName: "Test Bank" })
    const pid = start.body.payment.id
    expect((await api("admin").post(`/admin/finance/payments/${pid}/confirm-bank`, { bankReference: "BK-778", amountReceived: "100000" })).status).toBe(400)
    expect((await api("admin").post(`/admin/finance/payments/${pid}/confirm-bank`, { bankReference: "BK-778", amountReceived: "150000" })).status).toBe(204)
    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).paidAt).not.toBeNull()

    // Cancelling a paid booking puts it on the refund list; finance records the refund.
    expect((await api("customer").post(`/bookings/${id}/cancel`, { reason: "Goods not ready" })).status).toBe(204)
    const due = (await api("admin").get("/admin/finance/summary")).body.refundsDue
    expect(due.map((r: { id: string }) => r.id)).toContain(pid)
    expect((await api("admin").post(`/admin/finance/payments/${pid}/refund`, { method: "BANK_TRANSFER", externalReference: "RF-1" })).status).toBe(204)
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: pid } })).status).toBe("REFUNDED")
    expect((await api("admin").post(`/admin/finance/payments/${pid}/refund`, { method: "BANK_TRANSFER", externalReference: "RF-1" })).status).toBe(409)
  })

  it("records a failed MoMo payment with MTN's reason and lets the customer try again", async () => {
    const id = await newConfirmedBooking("80000")
    const start = await api("customer").post("/payments", { bookingId: id, method: "MTN_MOMO", phone: "+250788000111" })
    momo.answers.set(momo.requests.at(-1)!.requestId, { status: "FAILED", reason: "Not enough money in the MoMo account" })
    const res = await api("customer").get(`/payments/${start.body.payment.id}?refresh=1`)
    expect(res.body.payment).toMatchObject({ status: "FAILED", failureReason: "Not enough money in the MoMo account" })
    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).paidAt).toBeNull()
    expect((await api("customer").post("/payments", { bookingId: id, method: "MTN_MOMO", phone: "+250788000222" })).status).toBe(201)
  })

  it("test payment (development switch): offered only when on, and marks the booking paid through the normal path", async () => {
    const id = await newConfirmedBooking("50000")
    expect((await api("customer").post("/payments", { bookingId: id, method: "TEST" })).status).toBe(400)

    setTestPayments(true)
    try {
      const options = await api("customer").get(`/payments/options?bookingId=${id}`)
      expect(options.body.methods[0]).toMatchObject({ method: "TEST", sandbox: true })
      const res = await api("customer").post("/payments", { bookingId: id, method: "TEST" })
      expect(res.status, JSON.stringify(res.body)).toBe(201)
      expect(res.body.payment).toMatchObject({ provider: "TEST", status: "SUCCEEDED", amount: "50000" })
      expect(res.body.payment.providerTransactionId).toMatch(/^TEST-/)
      expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).paidAt).not.toBeNull()
      const ledger = await prisma.ledgerEntry.findMany({ where: { bookingId: id } })
      expect(ledger.map((l) => [l.type, l.method, l.amount.toString()])).toEqual([["CUSTOMER_PAYMENT", "TEST", "50000"]])
      expect((await api("customer").post("/payments", { bookingId: id, method: "TEST" })).status).toBe(409)
    } finally {
      setTestPayments(false)
    }
  })
})
