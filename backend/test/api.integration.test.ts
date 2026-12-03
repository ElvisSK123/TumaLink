/**
 * End-to-end HTTP tests against a real PostgreSQL database.
 * Set TEST_DATABASE_URL in backend/.env to a separate, migrated + seeded database to run them.
 */
import request from "supertest"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const enabled = Boolean(process.env.TEST_DATABASE_URL)
const suffix = Date.now().toString(36)
const email = (who: string) => `${who}.${suffix}@test.tumalink.local`
const phone = (n: number) => `+2507${String(Date.now()).slice(-7, -1)}${n}`.slice(0, 13)

describe.runIf(enabled)("TumaLink API (integration)", async () => {
  const { createApp } = await import("../src/app.ts")
  const { prisma } = await import("../src/lib/prisma.ts")
  const app = createApp()

  beforeAll(async () => {
    const roles = await prisma.role.count()
    if (roles === 0) throw new Error("Test database has no roles — run migrations and the seed against TEST_DATABASE_URL")
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: `${suffix}@test.tumalink.local` } } })
    await prisma.$disconnect()
  })

  it("reports health", async () => {
    const res = await request(app).get("/health")
    expect(res.status).toBe(200)
    expect(res.body.database).toBe("ok")
  })

  let customerToken = ""
  let refreshCookie = ""

  it("registers a customer and returns a session", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      accountType: "CUSTOMER",
      fullName: "Test Customer",
      email: email("customer"),
      phone: phone(1),
      password: "strongpass123",
    })
    expect(res.status).toBe(201)
    expect(res.body.user.roles).toEqual(["CUSTOMER"])
    expect(res.body.user).not.toHaveProperty("passwordHash")
    customerToken = res.body.accessToken
    refreshCookie = res.headers["set-cookie"]?.[0] ?? ""
    expect(refreshCookie).toMatch(/tl_rt=.+HttpOnly/i)
  })

  it("rejects a duplicate email", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      accountType: "CUSTOMER", fullName: "Dup", email: email("customer"), phone: phone(2), password: "strongpass123",
    })
    expect(res.status).toBe(409)
  })

  it("uses one generic message for unknown email and wrong password", async () => {
    const wrong = await request(app).post("/api/v1/auth/login").send({ email: email("customer"), password: "wrongpass123" })
    const unknown = await request(app).post("/api/v1/auth/login").send({ email: email("nobody"), password: "wrongpass123" })
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(wrong.body.error.message).toBe(unknown.body.error.message)
  })

  it("rotates refresh tokens and detects reuse", async () => {
    const first = await request(app).post("/api/v1/auth/refresh").set("Cookie", refreshCookie)
    expect(first.status).toBe(200)
    const rotated = first.headers["set-cookie"]?.[0] ?? ""
    // Re-using the old cookie revokes the whole family…
    const reuse = await request(app).post("/api/v1/auth/refresh").set("Cookie", refreshCookie)
    expect(reuse.status).toBe(401)
    // …including the newer token.
    const after = await request(app).post("/api/v1/auth/refresh").set("Cookie", rotated)
    expect(after.status).toBe(401)
  })

  it("enforces permissions per role", async () => {
    const asCustomer = (path: string) => request(app).get(path).set("Authorization", `Bearer ${customerToken}`)
    expect((await asCustomer("/api/v1/dashboards/customer")).status).toBe(200)
    expect((await asCustomer("/api/v1/vehicles")).status).toBe(403)
    expect((await asCustomer("/api/v1/admin/analytics")).status).toBe(403)
    expect((await request(app).get("/api/v1/dashboards/customer")).status).toBe(401)
  })

  it("lets a truck owner register a vehicle that starts pending verification", async () => {
    const reg = await request(app).post("/api/v1/auth/register").send({
      accountType: "TRUCK_OWNER",
      fullName: "Test Owner",
      email: email("owner"),
      phone: phone(3),
      password: "strongpass123",
      business: { city: "Musanze" },
    })
    expect(reg.status).toBe(201)
    const token = reg.body.accessToken
    const ref = await request(app).get("/api/v1/reference")
    const tipper = ref.body.vehicleCategories.find((c: { key: string }) => c.key === "TIPPER")

    const tooBig = await request(app).post("/api/v1/vehicles").set("Authorization", `Bearer ${token}`).send({
      categoryId: tipper.id, registrationNumber: `RAA ${suffix.slice(-3).toUpperCase()} A`, make: "Sinotruk", model: "Howo", manufactureYear: 2019, capacityKg: 90_000,
    })
    expect(tooBig.status).toBe(400)

    const res = await request(app).post("/api/v1/vehicles").set("Authorization", `Bearer ${token}`).send({
      categoryId: tipper.id, registrationNumber: `raa ${suffix.slice(-3)} a`, make: "Sinotruk", model: "Howo", manufactureYear: 2019, capacityKg: 16_000,
    })
    expect(res.status).toBe(201)
    expect(res.body.vehicle.verificationStatus).toBe("PENDING")
    expect(res.body.vehicle.registrationNumber).toBe(`RAA ${suffix.slice(-3).toUpperCase()} A`)

    const dash = await request(app).get("/api/v1/dashboards/transport").set("Authorization", `Bearer ${token}`)
    expect(dash.status).toBe(200)
    expect(dash.body.fleet.total).toBe(1)
    expect(dash.body.fleet.pendingVerification).toBe(1)
    await prisma.vehicle.deleteMany({ where: { id: res.body.vehicle.id } })
    await prisma.company.deleteMany({ where: { members: { some: { user: { email: email("owner") } } } } })
  })
})
