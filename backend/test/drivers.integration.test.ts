/**
 * Drivers are added by their company, not self-registered. Covers the one-time set-password link:
 * works once, newest link only, can't be re-issued once the driver has a password, other companies can't touch it.
 */
import request from "supertest"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const enabled = Boolean(process.env.TEST_DATABASE_URL)
const tag = `drv${Date.now().toString(36)}`
const email = (who: string) => `${who}.${tag}@test.tumalink.local`
let n = 0
const phone = () => `+25078${String(Date.now()).slice(-5)}${String(++n).padStart(2, "0")}`
const password = "strongpass123"
const licence = { licenceCategories: ["C"], licenceExpiresAt: new Date(Date.now() + 500 * 86_400_000).toISOString() }
const tokenOf = (url: string) => new URL(url).hash.replace("#token=", "")

describe.runIf(enabled)("drivers added by their company (integration)", async () => {
  const { createApp } = await import("../src/app.ts")
  const { prisma } = await import("../src/lib/prisma.ts")
  const app = createApp()
  const tokens: Record<string, string> = {}
  const companies: string[] = []
  const as = (who: string) => ({
    post: (p: string, body?: object) => request(app).post(`/api/v1${p}`).set("Authorization", `Bearer ${tokens[who]}`).send(body ?? {}),
    get: (p: string) => request(app).get(`/api/v1${p}`).set("Authorization", `Bearer ${tokens[who]}`),
  })
  let driverId = ""
  let firstLink = ""

  beforeAll(async () => {
    for (const who of ["company", "rival"]) {
      const res = await request(app)
        .post("/api/v1/auth/register")
        .send({ accountType: "TRANSPORT_COMPANY", fullName: `${who} manager`, email: email(who), phone: phone(), password, company: { legalName: `${who} ${tag}`, registrationNumber: `${who[0]}${tag}`, phone: phone(), city: "Kigali" } })
      expect(res.status, JSON.stringify(res.body)).toBe(201)
      tokens[who] = res.body.accessToken
      companies.push(res.body.user.companies[0].id)
    }
  })
  afterAll(async () => {
    const users = (await prisma.user.findMany({ where: { email: { endsWith: `${tag}@test.tumalink.local` } }, select: { id: true } })).map((u) => u.id)
    await prisma.company.deleteMany({ where: { id: { in: companies } } })
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } })
    await prisma.user.deleteMany({ where: { id: { in: users } } })
  })

  it("no longer accepts driver sign-ups", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({ accountType: "DRIVER", fullName: "Self Driver", email: email("self"), phone: phone(), password, driver: { licenceNumber: "SELF1234", ...licence } })
    expect(res.status).toBe(400)
  })

  it("a company adds a driver and gets a one-time set-password link", async () => {
    const res = await as("company").post("/drivers", { fullName: "New Driver", email: email("driver"), phone: phone(), licenceNumber: `N${tag}`, ...licence })
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    driverId = res.body.driver.id
    expect(res.body.driver.user.passwordSetupRequired).toBe(true)
    firstLink = res.body.setupLink.url
    expect(firstLink).toMatch(/\/set-password#token=/)

    // Nobody can sign in before the driver chooses a password.
    expect((await request(app).post("/api/v1/auth/login").send({ email: email("driver"), password })).status).toBe(401)
    // The email can't be reused for another account.
    const dup = await as("company").post("/drivers", { fullName: "Dup", email: email("driver"), phone: phone(), licenceNumber: `D${tag}`, ...licence })
    expect(dup.status).toBe(409)
  })

  it("only the newest link works, and only the company that added the driver can issue one", async () => {
    expect((await as("rival").post(`/drivers/${driverId}/setup-link`)).status).toBe(404)
    const again = await as("company").post(`/drivers/${driverId}/setup-link`)
    expect(again.status).toBe(200)
    expect((await request(app).post("/api/v1/auth/password-setup/check").send({ token: tokenOf(firstLink) })).status).toBe(404)

    const token = tokenOf(again.body.setupLink.url)
    const check = await request(app).post("/api/v1/auth/password-setup/check").send({ token })
    expect(check.body).toEqual({ fullName: "New Driver", email: email("driver") })

    expect((await request(app).post("/api/v1/auth/password-setup").send({ token, password: "short" })).status).toBe(400)
    const done = await request(app).post("/api/v1/auth/password-setup").send({ token, password })
    expect(done.status).toBe(200)
    expect(done.body.user.roles).toContain("DRIVER")
    expect(done.headers["set-cookie"]?.[0]).toMatch(/tl_rt=/)

    // Used once only, and the driver can now sign in normally.
    expect((await request(app).post("/api/v1/auth/password-setup").send({ token, password: "anotherpass123" })).status).toBe(404)
    expect((await request(app).post("/api/v1/auth/login").send({ email: email("driver"), password })).status).toBe(200)
  })

  it("can't issue a new link once the driver has a password", async () => {
    expect((await as("company").post(`/drivers/${driverId}/setup-link`)).status).toBe(403)
    const list = await as("company").get("/drivers")
    expect(list.body.items.find((d: { id: string }) => d.id === driverId).user.passwordSetupRequired).toBe(false)
  })
})
