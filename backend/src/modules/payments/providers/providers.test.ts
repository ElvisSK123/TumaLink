import { describe, expect, it, vi } from "vitest"
import { toAirtelStatus } from "./airtel-money.ts"
import { MtnMomoProvider, toMomoStatus } from "./mtn-momo.ts"

const cfg = { baseUrl: "https://sandbox.momodeveloper.mtn.com", environment: "sandbox", subscriptionKey: "sub-key", apiUser: "api-user", apiKey: "api-key", currency: "EUR" }

function momoFetch(handlers: Record<string, () => Response>) {
  return vi.fn(async (url: string | URL) => {
    const path = new URL(String(url)).pathname
    const key = Object.keys(handlers).find((k) => path.startsWith(k))
    return key ? handlers[key]() : new Response("not found", { status: 404 })
  })
}

describe("MTN MoMo status mapping", () => {
  it("treats only SUCCESSFUL as paid", () => {
    expect(toMomoStatus({ status: "SUCCESSFUL", financialTransactionId: "123" })).toEqual({ status: "SUCCEEDED", providerTransactionId: "123" })
    expect(toMomoStatus({ status: "PENDING" })).toEqual({ status: "PENDING" })
    expect(toMomoStatus({})).toEqual({ status: "PENDING" })
  })

  it("explains failures in plain language", () => {
    expect(toMomoStatus({ status: "FAILED", reason: "NOT_ENOUGH_FUNDS" })).toEqual({ status: "FAILED", reason: "Not enough money in the MoMo account" })
    expect(toMomoStatus({ status: "REJECTED", reason: { code: "APPROVAL_REJECTED" } })).toEqual({ status: "FAILED", reason: "The payer rejected the payment on their phone" })
    expect(toMomoStatus({ status: "FAILED", reason: "SOMETHING_NEW" })).toEqual({ status: "FAILED", reason: "MTN MoMo: SOMETHING_NEW" })
  })
})

describe("MTN MoMo client", () => {
  it("signs in once and sends a request-to-pay with MTN's required headers", async () => {
    const fetchMock = momoFetch({
      "/collection/token/": () => new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 })),
      "/collection/v1_0/requesttopay": () => new Response(null, { status: 202 }),
    })
    const p = new MtnMomoProvider(cfg, fetchMock as unknown as typeof fetch)
    await p.requestPayment({ requestId: "11111111-1111-4111-8111-111111111111", reference: "TLP-2612-000001", amount: "95000", currency: "RWF", phone: "+250788123456", description: "TumaLink TL-2612-000001" })
    await p.requestPayment({ requestId: "22222222-2222-4222-8222-222222222222", reference: "TLP-2612-000002", amount: "1000", currency: "RWF", phone: "+250788123456", description: "x" })

    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][]
    const tokenCalls = calls.filter(([u]) => String(u).includes("/collection/token/"))
    expect(tokenCalls).toHaveLength(1)
    expect((tokenCalls[0][1].headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("api-user:api-key").toString("base64")}`)

    const [, init] = calls.find(([u]) => String(u).endsWith("/requesttopay"))!
    const headers = init.headers as Record<string, string>
    expect(headers.Authorization).toBe("Bearer tok")
    expect(headers["X-Reference-Id"]).toBe("11111111-1111-4111-8111-111111111111")
    expect(headers["X-Target-Environment"]).toBe("sandbox")
    expect(headers["Ocp-Apim-Subscription-Key"]).toBe("sub-key")
    expect(JSON.parse(String(init.body))).toEqual({
      amount: "95000",
      currency: "EUR", // sandbox override
      externalId: "TLP-2612-000001",
      payer: { partyIdType: "MSISDN", partyId: "250788123456" },
      payerMessage: "TumaLink TL-2612-000001",
      payeeNote: "TLP-2612-000001",
    })
  })

  it("reports a refused request instead of pretending it worked", async () => {
    const p = new MtnMomoProvider(cfg, momoFetch({
      "/collection/token/": () => new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 })),
      "/collection/v1_0/requesttopay": () => new Response("Payer not found", { status: 400 }),
    }) as unknown as typeof fetch)
    await expect(p.requestPayment({ requestId: "x", reference: "r", amount: "1", currency: "RWF", phone: "+250788000000", description: "d" })).rejects.toThrow("didn't accept the payment request (400)")
  })

  it("reads the status of a request", async () => {
    const p = new MtnMomoProvider(cfg, momoFetch({
      "/collection/token/": () => new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 })),
      "/collection/v1_0/requesttopay/": () => new Response(JSON.stringify({ status: "SUCCESSFUL", financialTransactionId: "987654" })),
    }) as unknown as typeof fetch)
    expect(await p.getStatus("abc")).toEqual({ status: "SUCCEEDED", providerTransactionId: "987654" })
  })

  it("fails a request MTN has never heard of", async () => {
    const p = new MtnMomoProvider(cfg, momoFetch({ "/collection/token/": () => new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 })) }) as unknown as typeof fetch)
    expect((await p.getStatus("missing")).status).toBe("FAILED")
  })
})

describe("Airtel Money status mapping", () => {
  it("maps TS/TF and keeps everything else pending", () => {
    expect(toAirtelStatus({ data: { transaction: { status: "TS", airtel_money_id: "AM1" } } })).toEqual({ status: "SUCCEEDED", providerTransactionId: "AM1" })
    expect(toAirtelStatus({ data: { transaction: { status: "TF", message: "Insufficient balance" } } })).toEqual({ status: "FAILED", reason: "Insufficient balance" })
    expect(toAirtelStatus({ data: { transaction: { status: "TIP" } } })).toEqual({ status: "PENDING" })
    expect(toAirtelStatus({ data: { transaction: { status: "TA" } } })).toEqual({ status: "PENDING" })
  })
})
