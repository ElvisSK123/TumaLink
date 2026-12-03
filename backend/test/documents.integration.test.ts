/** Document uploads end to end: real API + database, files written to a temporary folder. */
import { mkdtemp, readdir, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import request from "supertest"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const enabled = Boolean(process.env.TEST_DATABASE_URL)
const tag = `doc${Date.now().toString(36)}`
const email = (who: string) => `${who}.${tag}@test.tumalink.local`
let n = 0
const phone = () => `+25072${String(Date.now()).slice(-5)}${String(++n).padStart(2, "0")}`
const password = "strongpass123"
const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n")
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)])

describe.runIf(enabled)("documents (integration)", async () => {
  const { createApp } = await import("../src/app.ts")
  const { setStorage } = await import("../src/modules/documents/storage/index.ts")
  const { LocalStorage } = await import("../src/modules/documents/storage/local.ts")
  const { prisma } = await import("../src/lib/prisma.ts")
  const dir = await mkdtemp(path.join(os.tmpdir(), "tl-docs-"))
  setStorage(new LocalStorage(dir))
  const app = createApp()
  const tokens: Record<string, string> = {}
  let companyId = ""
  let vehicleId = ""
  let bookingId = ""
  const up = (who: string, kind: string, id: string, type: string, file: Buffer, name: string) =>
    request(app).post("/api/v1/documents").set("Authorization", `Bearer ${tokens[who]}`).field("targetKind", kind).field("targetId", id).field("type", type).attach("file", file, name)
  const get = (who: string, p: string) => request(app).get(`/api/v1${p}`).set("Authorization", `Bearer ${tokens[who]}`)

  beforeAll(async () => {
    const reg = async (who: string, body: object) => {
      const res = await request(app).post("/api/v1/auth/register").send({ password, phone: phone(), email: email(who), ...body })
      expect(res.status, JSON.stringify(res.body)).toBe(201)
      tokens[who] = res.body.accessToken
      return res.body
    }
    const co = await reg("company", { accountType: "TRANSPORT_COMPANY", fullName: "Doc Manager", company: { legalName: `Doc Haulage ${tag}`, registrationNumber: `D${tag}`, phone: phone(), city: "Kigali" } })
    companyId = co.user.companies[0].id
    await reg("other", { accountType: "TRANSPORT_COMPANY", fullName: "Other Manager", company: { legalName: `Other Haulage ${tag}`, registrationNumber: `O${tag}`, phone: phone(), city: "Huye" } })
    await reg("customer", { accountType: "CUSTOMER", fullName: "Doc Customer" })
    const admin = await reg("admin", { accountType: "CUSTOMER", fullName: "Doc Admin" })
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "PLATFORM_ADMIN" } })
    await prisma.userRole.create({ data: { userId: admin.user.id, roleId: role.id } })
    tokens.admin = (await request(app).post("/api/v1/auth/login").send({ email: email("admin"), password })).body.accessToken
    const ref = await request(app).get("/api/v1/reference")
    const heavy = ref.body.vehicleCategories.find((c: { key: string }) => c.key === "HEAVY_CARGO").id
    vehicleId = (await request(app).post("/api/v1/vehicles").set("Authorization", `Bearer ${tokens.company}`).send({ categoryId: heavy, registrationNumber: `RD ${tag.slice(-4).toUpperCase()}`, make: "Isuzu", model: "FVZ", manufactureYear: 2020, capacityKg: 15000 })).body.vehicle.id
    bookingId = (await request(app).post("/api/v1/bookings").set("Authorization", `Bearer ${tokens.customer}`).send({ division: "MOVING", serviceKey: "MOVING_HOUSE", pickup: { addressLine: "KG 11 Ave", city: "Kigali" }, dropoff: { addressLine: "Rebero", city: "Kigali" }, cargoDescription: "2-bedroom house", vehicleCategoryId: ref.body.vehicleCategories.find((c: { key: string }) => c.key === "BOX_TRUCK").id })).body.booking.id
  })

  afterAll(async () => {
    const users = (await prisma.user.findMany({ where: { email: { endsWith: `${tag}@test.tumalink.local` } }, select: { id: true } })).map((u) => u.id)
    const companies = (await prisma.companyMember.findMany({ where: { userId: { in: users } }, select: { companyId: true } })).map((c) => c.companyId)
    await prisma.document.deleteMany({ where: { uploadedById: { in: users } } })
    await prisma.booking.deleteMany({ where: { customerId: { in: users } } })
    await prisma.vehicle.deleteMany({ where: { companyId: { in: companies } } })
    await prisma.company.deleteMany({ where: { id: { in: companies } } })
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } })
    await prisma.user.deleteMany({ where: { id: { in: users } } })
    setStorage(null)
    await rm(dir, { recursive: true, force: true })
    await prisma.$disconnect()
  })

  let docId = ""

  it("stores a real PDF for the company's vehicle, pending review", async () => {
    const res = await up("company", "vehicle", vehicleId, "VEHICLE_INSURANCE", pdf, "../../Insurance RAD.pdf")
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    expect(res.body.document).toMatchObject({ type: "VEHICLE_INSURANCE", status: "PENDING", fileName: "Insurance RAD.pdf", mimeType: "application/pdf" })
    docId = res.body.document.id
  })

  it("rejects files that aren't what they claim, and wrong kinds of papers", async () => {
    expect((await up("company", "vehicle", vehicleId, "VEHICLE_INSURANCE", Buffer.from("MZ fake program"), "insurance.pdf")).status).toBe(400)
    expect((await up("company", "vehicle", vehicleId, "DRIVING_LICENCE", pdf, "licence.pdf")).status).toBe(400)
    expect((await up("company", "vehicle", vehicleId, "VEHICLE_PHOTO", pdf, "photo.pdf")).status).toBe(400)
    const big = await up("company", "vehicle", vehicleId, "VEHICLE_INSURANCE", Buffer.concat([pdf, Buffer.alloc(10 * 1024 * 1024)]), "huge.pdf")
    expect(big.status).toBe(400)
    expect(big.body.error.message).toMatch(/10 MB/)
  })

  it("only lets the right people add or see papers", async () => {
    expect((await up("other", "vehicle", vehicleId, "VEHICLE_INSURANCE", pdf, "x.pdf")).status).toBe(403)
    expect((await up("customer", "company", companyId, "COMPANY_REGISTRATION", pdf, "x.pdf")).status).toBe(403)
    expect((await get("other", `/documents?kind=vehicle&id=${vehicleId}`)).status).toBe(403)
    expect((await get("other", `/documents/${docId}/file`)).status).toBe(403)
    const mine = await get("company", `/documents?kind=vehicle&id=${vehicleId}`)
    expect(mine.body.items).toHaveLength(1)
  })

  it("serves the exact bytes with safe headers", async () => {
    const res = await get("company", `/documents/${docId}/file`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = []
      r.on("data", (c: Buffer) => chunks.push(c))
      r.on("end", () => cb(null, Buffer.concat(chunks)))
    })
    expect(res.status).toBe(200)
    expect(res.headers["content-type"]).toBe("application/pdf")
    expect(res.headers["x-content-type-options"]).toBe("nosniff")
    expect((res.body as Buffer).equals(pdf)).toBe(true)
  })

  it("shows papers in the verification queue and lets admins review them", async () => {
    const queue = await get("admin", "/admin/verifications")
    const v = queue.body.vehicles.find((x: { id: string }) => x.id === vehicleId)
    expect(v.documents.map((d: { id: string }) => d.id)).toContain(docId)
    expect(queue.body.required.vehicle).toEqual(["VEHICLE_REGISTRATION", "VEHICLE_INSURANCE"])
    expect((await request(app).post(`/api/v1/documents/${docId}/review`).set("Authorization", `Bearer ${tokens.admin}`).send({ decision: "REJECTED" })).status).toBe(400)
    expect((await request(app).post(`/api/v1/documents/${docId}/review`).set("Authorization", `Bearer ${tokens.admin}`).send({ decision: "APPROVED" })).status).toBe(204)
    // Approved papers stay on record.
    expect((await request(app).delete(`/api/v1/documents/${docId}`).set("Authorization", `Bearer ${tokens.company}`)).status).toBe(409)
  })

  it("lets the uploader delete a pending document and removes the file", async () => {
    const res = await up("company", "company", companyId, "COMPANY_REGISTRATION", pdf, "rdb.pdf")
    const before = (await readdir(dir, { recursive: true })).filter((f) => String(f).endsWith(".pdf")).length
    expect((await request(app).delete(`/api/v1/documents/${res.body.document.id}`).set("Authorization", `Bearer ${tokens.other}`)).status).toBe(403)
    expect((await request(app).delete(`/api/v1/documents/${res.body.document.id}`).set("Authorization", `Bearer ${tokens.company}`)).status).toBe(204)
    const after = (await readdir(dir, { recursive: true })).filter((f) => String(f).endsWith(".pdf")).length
    expect(after).toBe(before - 1)
  })

  it("customers attach item photos to their booking (images only)", async () => {
    expect((await up("customer", "booking", bookingId, "ITEM_PHOTO", pdf, "sofa.pdf")).status).toBe(400)
    const res = await up("customer", "booking", bookingId, "ITEM_PHOTO", png, "sofa.png")
    expect(res.status).toBe(201)
    expect(res.body.document.status).toBe("APPROVED")
    expect((await up("company", "booking", bookingId, "ITEM_PHOTO", png, "x.png")).status).toBe(403)
    const detail = await get("customer", `/bookings/${bookingId}`)
    expect(detail.body.booking.documents.map((d: { type: string }) => d.type)).toEqual(["ITEM_PHOTO"])
  })
})
