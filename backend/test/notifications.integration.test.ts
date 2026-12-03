/**
 * Email/SMS outbox against a real database with fake senders:
 * queued with the in-app notification → sent by the worker, preferences respected,
 * honest "not sent" when a channel isn't set up, retries and permanent failures, rollback safety.
 */
import request from "supertest"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { DeliveryError, type EmailProvider, type OutgoingEmail, type OutgoingSms, type SmsProvider } from "../src/modules/notifications/channels/types.ts"

const enabled = Boolean(process.env.TEST_DATABASE_URL)
const tag = `ntf${Date.now().toString(36)}`
const email = (who: string) => `${who}.${tag}@test.tumalink.local`
const phone = `+25072${String(Date.now()).slice(-7)}`

class FakeEmail implements EmailProvider {
  readonly name = "fake-email"
  sent: OutgoingEmail[] = []
  fail: DeliveryError | null = null
  async send(m: OutgoingEmail) {
    if (this.fail) throw this.fail
    this.sent.push(m)
    return { providerMessageId: `em_${this.sent.length}` }
  }
}
class FakeSms implements SmsProvider {
  readonly name = "fake-sms"
  sent: OutgoingSms[] = []
  async send(m: OutgoingSms) {
    this.sent.push(m)
    return { providerMessageId: `sms_${this.sent.length}` }
  }
}

describe.runIf(enabled)("email and SMS notifications (integration)", async () => {
  const { createApp } = await import("../src/app.ts")
  const { prisma } = await import("../src/lib/prisma.ts")
  const { notify } = await import("../src/modules/notifications/notifications.service.ts")
  const { processDueDeliveries, MAX_ATTEMPTS } = await import("../src/modules/notifications/delivery.worker.ts")
  const { setChannelProviders } = await import("../src/modules/notifications/channels/index.ts")
  const app = createApp()
  const mail = new FakeEmail()
  const sms = new FakeSms()
  let userId = ""
  let token = ""
  const deliveries = () => prisma.notificationDelivery.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })

  beforeAll(async () => {
    const res = await request(app).post("/api/v1/auth/register").send({ accountType: "CUSTOMER", fullName: "Notify Customer", email: email("customer"), phone, password: "strongpass123" })
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    userId = res.body.user.id
    token = res.body.accessToken
  })
  afterAll(async () => {
    setChannelProviders(null)
    await prisma.user.deleteMany({ where: { email: { endsWith: `${tag}@test.tumalink.local` } } })
  })

  it("queues email and SMS with the in-app notification, then the worker sends them", async () => {
    setChannelProviders({ email: mail, sms })
    await notify({ userId, type: "payment.succeeded", title: "Payment received for TL-TEST", body: "RWF 95,000 confirmed." })
    const queued = await deliveries()
    expect(queued.map((d) => [d.channel, d.status])).toEqual([["EMAIL", "QUEUED"], ["SMS", "QUEUED"]])

    await processDueDeliveries()
    expect(mail.sent.find((m) => m.to === email("customer"))).toMatchObject({ subject: "Payment received for TL-TEST" })
    expect(sms.sent.find((m) => m.to === phone)?.text).toBe("TumaLink: Payment received for TL-TEST. RWF 95,000 confirmed.")
    const done = await deliveries()
    expect(done.every((d) => d.status === "SENT" && d.sentAt && d.attempts === 1 && d.providerMessageId)).toBe(true)
  })

  it("emails but doesn't text for routine events", async () => {
    await prisma.notificationDelivery.deleteMany({ where: { userId } })
    await notify({ userId, type: "document.rejected", title: "Document not accepted", body: "Blurry copy." })
    expect((await deliveries()).map((d) => d.channel)).toEqual(["EMAIL"])
  })

  it("respects the user's settings", async () => {
    await prisma.notificationDelivery.deleteMany({ where: { userId } })
    const off = await request(app).patch("/api/v1/users/me/notification-settings").set("Authorization", `Bearer ${token}`).send({ sms: false })
    expect(off.status).toBe(200)
    expect(off.body.sms).toMatchObject({ enabled: false, available: true })
    await notify({ userId, type: "trip.delivered", title: "TL-TEST delivered", body: "Please confirm." })
    expect((await deliveries()).map((d) => d.channel)).toEqual(["EMAIL"])
    await request(app).patch("/api/v1/users/me/notification-settings").set("Authorization", `Bearer ${token}`).send({ sms: true })

    const bad = await request(app).patch("/api/v1/users/me/notification-settings").set("Authorization", `Bearer ${token}`).send({ push: true })
    expect(bad.status).toBe(400)
  })

  it("records messages as not sent when a channel isn't set up, instead of pretending", async () => {
    await prisma.notificationDelivery.deleteMany({ where: { userId } })
    setChannelProviders({ email: null, sms: null })
    await notify({ userId, type: "payment.failed", title: "Bank transfer not found", body: "Check the reference." })
    const rows = await deliveries()
    expect(rows.map((d) => d.status)).toEqual(["SKIPPED", "SKIPPED"])
    expect(rows[0].lastError).toMatch(/isn't set up/)

    const settings = await request(app).get("/api/v1/users/me/notification-settings").set("Authorization", `Bearer ${token}`)
    expect(settings.body.email.available).toBe(false)
    expect(settings.body.recent[0]).toMatchObject({ status: "SKIPPED" })
  })

  it("retries temporary failures and stops on permanent ones", async () => {
    await prisma.notificationDelivery.deleteMany({ where: { userId } })
    setChannelProviders({ email: mail, sms: null })
    mail.fail = new DeliveryError("Resend 429: Too many requests", false)
    await notify({ userId, type: "company.verified", title: "Company verified", body: "Welcome." })
    await processDueDeliveries()
    let [row] = await deliveries()
    expect(row).toMatchObject({ status: "QUEUED", attempts: 1, lastError: "Resend 429: Too many requests" })
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now())

    // Not due yet: nothing happens.
    await processDueDeliveries()
    expect((await deliveries())[0].attempts).toBe(1)

    // Last allowed attempt fails → gives up.
    await prisma.notificationDelivery.update({ where: { id: row.id }, data: { attempts: MAX_ATTEMPTS - 1, nextAttemptAt: new Date(Date.now() - 1000) } })
    await processDueDeliveries()
    ;[row] = await deliveries()
    expect(row).toMatchObject({ status: "FAILED", attempts: MAX_ATTEMPTS })

    // Permanent error → fails on the first try.
    mail.fail = new DeliveryError("Resend 422: Invalid `to` field", true)
    await notify({ userId, type: "company.verified", title: "Again", body: "x" })
    await processDueDeliveries()
    const last = (await deliveries()).at(-1)!
    expect(last).toMatchObject({ status: "FAILED", attempts: 1 })
    mail.fail = null
  })

  it("sends nothing when the action that caused the notification rolls back", async () => {
    await prisma.notificationDelivery.deleteMany({ where: { userId } })
    setChannelProviders({ email: mail, sms })
    await expect(
      prisma.$transaction(async (tx) => {
        await notify({ userId, type: "payment.succeeded", title: "Should not send", body: "x" }, tx)
        throw new Error("rolled back")
      }),
    ).rejects.toThrow("rolled back")
    expect(await deliveries()).toHaveLength(0)
  })
})
