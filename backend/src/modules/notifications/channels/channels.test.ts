import { describe, expect, it, vi } from "vitest"
import { AfricasTalkingSmsProvider, toAtResult } from "./africas-talking.ts"
import { ResendEmailProvider } from "./resend.ts"
import { DeliveryError } from "./types.ts"
import { channelsFor } from "../policy.ts"
import { renderEmail, renderSms, SMS_MAX_LENGTH } from "../render.ts"

const reply = (status: number, body: unknown) => vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }))

describe("Resend email", () => {
  const message = { to: "a@example.com", subject: "Hi", text: "t", html: "<p>h</p>" }

  it("sends with the API key and returns Resend's id", async () => {
    const f = reply(200, { id: "em_123" })
    const p = new ResendEmailProvider({ apiKey: "re_key", from: "TumaLink <n@tumalink.rw>" }, f as unknown as typeof fetch)
    await expect(p.send(message)).resolves.toEqual({ providerMessageId: "em_123" })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://api.resend.com/emails")
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_key")
    expect(JSON.parse(String(init.body))).toMatchObject({ from: "TumaLink <n@tumalink.rw>", to: ["a@example.com"], subject: "Hi" })
  })

  it("gives up on invalid messages but retries rate limits and outages", async () => {
    const bad = new ResendEmailProvider({ apiKey: "k", from: "f" }, reply(422, { message: "Invalid `to` field" }) as unknown as typeof fetch)
    await expect(bad.send(message)).rejects.toMatchObject({ permanent: true })
    const limited = new ResendEmailProvider({ apiKey: "k", from: "f" }, reply(429, { message: "Too many requests" }) as unknown as typeof fetch)
    await expect(limited.send(message)).rejects.toMatchObject({ permanent: false })
    const down = new ResendEmailProvider({ apiKey: "k", from: "f" }, vi.fn(async () => Promise.reject(new Error("ECONNRESET"))) as unknown as typeof fetch)
    await expect(down.send(message)).rejects.toBeInstanceOf(DeliveryError)
  })
})

describe("Africa's Talking SMS", () => {
  const cfg = { baseUrl: "https://api.sandbox.africastalking.com", username: "sandbox", apiKey: "at_key", senderId: "TUMALINK" }

  it("posts the form Africa's Talking expects", async () => {
    const f = reply(201, { SMSMessageData: { Message: "Sent to 1/1", Recipients: [{ statusCode: 101, number: "+250788123456", status: "Success", messageId: "ATXid_1" }] } })
    const p = new AfricasTalkingSmsProvider(cfg, f as unknown as typeof fetch)
    await expect(p.send({ to: "+250788123456", text: "Hello" })).resolves.toEqual({ providerMessageId: "ATXid_1" })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://api.sandbox.africastalking.com/version1/messaging")
    expect((init.headers as Record<string, string>).apiKey).toBe("at_key")
    const form = new URLSearchParams(String(init.body))
    expect(Object.fromEntries(form)).toEqual({ username: "sandbox", to: "+250788123456", message: "Hello", from: "TUMALINK" })
  })

  it("maps recipient status codes", () => {
    expect(toAtResult({ statusCode: 102, messageId: "x" })).toEqual({ providerMessageId: "x" })
    expect(() => toAtResult({ statusCode: 403, status: "InvalidPhoneNumber" })).toThrow(expect.objectContaining({ permanent: true }))
    expect(() => toAtResult({ statusCode: 405, status: "InsufficientBalance" })).toThrow(expect.objectContaining({ permanent: false }))
  })

  it("treats an error reply as retryable", async () => {
    const p = new AfricasTalkingSmsProvider(cfg, reply(401, "The supplied authentication is invalid") as unknown as typeof fetch)
    await expect(p.send({ to: "+250788123456", text: "x" })).rejects.toMatchObject({ permanent: false })
  })
})

describe("notification policy and messages", () => {
  it("texts only time-sensitive events and keeps trip steps out of email", () => {
    expect(channelsFor("payment.succeeded")).toEqual({ email: true, sms: true })
    expect(channelsFor("document.rejected")).toEqual({ email: true, sms: false })
    expect(channelsFor("trip.loading")).toEqual({ email: false, sms: false })
    expect(channelsFor("trip.in_transit")).toEqual({ email: false, sms: true })
  })

  it("keeps SMS within two segments", () => {
    expect(renderSms("Payment received", "RWF 95,000 confirmed")).toBe("TumaLink: Payment received. RWF 95,000 confirmed")
    expect(renderSms("x", "y".repeat(500)).length).toBe(SMS_MAX_LENGTH)
  })

  it("escapes user-provided text in email HTML", () => {
    const { html, text } = renderEmail({ subject: "<b>Hi</b>", body: "Note: <script>alert(1)</script>", webUrl: "http://localhost:5180/" })
    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;script&gt;")
    expect(text).toContain("Open TumaLink: http://localhost:5180")
  })
})
