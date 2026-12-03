import { AppError } from "../../../lib/errors.ts"
import type { CollectionRequest, CollectionStatus, MobileMoneyProvider } from "./types.ts"

export interface AirtelConfig {
  baseUrl: string
  clientId: string
  clientSecret: string
  country: string
  currency: string
}

/**
 * Airtel Money Collections (USSD push). Built to Airtel's Open API specification but
 * NOT yet tested against Airtel: it stays disabled until AIRTEL_CLIENT_ID/SECRET are configured.
 */
export class AirtelMoneyProvider implements MobileMoneyProvider {
  readonly key = "AIRTEL_MONEY" as const
  readonly label = "Airtel Money"
  readonly isSandbox: boolean
  private token: { value: string; expiresAt: number } | null = null
  private readonly cfg: AirtelConfig
  private readonly fetchImpl: typeof fetch

  constructor(cfg: AirtelConfig, fetchImpl: typeof fetch = fetch) {
    this.cfg = cfg
    this.fetchImpl = fetchImpl
    this.isSandbox = cfg.baseUrl.includes("uat")
  }

  private async accessToken() {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.value
    const res = await this.fetchImpl(`${this.cfg.baseUrl}/auth/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "*/*" },
      body: JSON.stringify({ client_id: this.cfg.clientId, client_secret: this.cfg.clientSecret, grant_type: "client_credentials" }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new AppError("SERVICE_UNAVAILABLE", `Airtel Money sign-in failed (${res.status})`)
    const body = (await res.json()) as { access_token: string; expires_in: number | string }
    this.token = { value: body.access_token, expiresAt: Date.now() + Number(body.expires_in) * 1000 }
    return body.access_token
  }

  private async headers() {
    return {
      Authorization: `Bearer ${await this.accessToken()}`,
      "Content-Type": "application/json",
      Accept: "*/*",
      "X-Country": this.cfg.country,
      "X-Currency": this.cfg.currency,
    }
  }

  async requestPayment(req: CollectionRequest) {
    // Airtel expects the national number without the country code.
    const msisdn = req.phone.replace(/^\+250/, "").replace(/^\+/, "")
    const res = await this.fetchImpl(`${this.cfg.baseUrl}/merchant/v1/payments/`, {
      method: "POST",
      headers: await this.headers(),
      body: JSON.stringify({
        reference: req.reference,
        subscriber: { country: this.cfg.country, currency: this.cfg.currency, msisdn },
        transaction: { amount: Number(req.amount), country: this.cfg.country, currency: this.cfg.currency, id: req.requestId },
      }),
      signal: AbortSignal.timeout(20_000),
    })
    const body = (await res.json().catch(() => ({}))) as { status?: { success?: boolean; message?: string } }
    if (!res.ok || body.status?.success === false) {
      throw new AppError("SERVICE_UNAVAILABLE", `Airtel Money didn't accept the payment request${body.status?.message ? `: ${body.status.message}` : ""}`)
    }
  }

  async getStatus(requestId: string): Promise<CollectionStatus> {
    const res = await this.fetchImpl(`${this.cfg.baseUrl}/standard/v1/payments/${requestId}`, { headers: await this.headers(), signal: AbortSignal.timeout(15_000) })
    if (!res.ok) throw new AppError("SERVICE_UNAVAILABLE", `Airtel Money status check failed (${res.status})`)
    return toAirtelStatus((await res.json()) as AirtelStatusBody)
  }
}

export interface AirtelStatusBody {
  data?: { transaction?: { status?: string; airtel_money_id?: string; message?: string } }
}

/** TS = success, TF = failed, TIP/TA = in progress/ambiguous. Exported for tests. */
export function toAirtelStatus(body: AirtelStatusBody): CollectionStatus {
  const t = body.data?.transaction
  if (t?.status === "TS") return { status: "SUCCEEDED", providerTransactionId: t.airtel_money_id ?? null }
  if (t?.status === "TF") return { status: "FAILED", reason: t.message ?? "Airtel Money payment failed" }
  return { status: "PENDING" }
}
