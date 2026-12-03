import { AppError } from "../../../lib/errors.ts"
import type { CollectionRequest, CollectionStatus, MobileMoneyProvider } from "./types.ts"

export interface MtnMomoConfig {
  baseUrl: string
  environment: string
  subscriptionKey: string
  apiUser: string
  apiKey: string
  /** Overrides the booking currency (the sandbox only accepts EUR). */
  currency?: string
  callbackUrl?: string
}

/** MTN MoMo Collections API: request-to-pay + status. https://momodeveloper.mtn.com */
export class MtnMomoProvider implements MobileMoneyProvider {
  readonly key = "MTN_MOMO" as const
  readonly label = "MTN Mobile Money"
  readonly isSandbox: boolean
  private token: { value: string; expiresAt: number } | null = null
  private readonly cfg: MtnMomoConfig
  private readonly fetchImpl: typeof fetch

  constructor(cfg: MtnMomoConfig, fetchImpl: typeof fetch = fetch) {
    this.cfg = cfg
    this.fetchImpl = fetchImpl
    this.isSandbox = cfg.environment === "sandbox"
  }

  private async accessToken() {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.value
    const res = await this.fetchImpl(`${this.cfg.baseUrl}/collection/token/`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.cfg.apiUser}:${this.cfg.apiKey}`).toString("base64")}`,
        "Ocp-Apim-Subscription-Key": this.cfg.subscriptionKey,
      },
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new AppError("SERVICE_UNAVAILABLE", `MTN MoMo sign-in failed (${res.status}). Check the MoMo API user and key.`)
    const body = (await res.json()) as { access_token: string; expires_in: number }
    this.token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 }
    return body.access_token
  }

  async requestPayment(req: CollectionRequest) {
    const res = await this.fetchImpl(`${this.cfg.baseUrl}/collection/v1_0/requesttopay`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await this.accessToken()}`,
        "X-Reference-Id": req.requestId,
        "X-Target-Environment": this.cfg.environment,
        "Ocp-Apim-Subscription-Key": this.cfg.subscriptionKey,
        "Content-Type": "application/json",
        ...(this.cfg.callbackUrl ? { "X-Callback-Url": this.cfg.callbackUrl } : {}),
      },
      body: JSON.stringify({
        amount: req.amount,
        currency: this.cfg.currency ?? req.currency,
        externalId: req.reference,
        payer: { partyIdType: "MSISDN", partyId: req.phone.replace(/^\+/, "") },
        payerMessage: req.description.slice(0, 160),
        payeeNote: req.reference,
      }),
      signal: AbortSignal.timeout(20_000),
    })
    if (res.status !== 202) {
      const detail = await res.text().catch(() => "")
      throw new AppError("SERVICE_UNAVAILABLE", `MTN MoMo didn't accept the payment request (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`)
    }
  }

  async getStatus(requestId: string): Promise<CollectionStatus> {
    const res = await this.fetchImpl(`${this.cfg.baseUrl}/collection/v1_0/requesttopay/${requestId}`, {
      headers: {
        Authorization: `Bearer ${await this.accessToken()}`,
        "X-Target-Environment": this.cfg.environment,
        "Ocp-Apim-Subscription-Key": this.cfg.subscriptionKey,
      },
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status === 404) return { status: "FAILED", reason: "MTN MoMo has no record of this payment request" }
    if (!res.ok) throw new AppError("SERVICE_UNAVAILABLE", `MTN MoMo status check failed (${res.status})`)
    return toMomoStatus((await res.json()) as MomoStatusBody)
  }
}

export interface MomoStatusBody {
  status?: string
  financialTransactionId?: string
  reason?: string | { code?: string; message?: string }
}

const reasonText: Record<string, string> = {
  APPROVAL_REJECTED: "The payer rejected the payment on their phone",
  EXPIRED: "The payer didn't approve the payment in time",
  NOT_ENOUGH_FUNDS: "Not enough money in the MoMo account",
  PAYER_NOT_FOUND: "This number isn't registered for MTN Mobile Money",
  PAYER_LIMIT_REACHED: "The payer's MoMo limit was reached",
  INTERNAL_PROCESSING_ERROR: "MTN MoMo couldn't process the payment",
}

/** Maps MTN's status body onto ours. Exported for tests. */
export function toMomoStatus(body: MomoStatusBody): CollectionStatus {
  switch (body.status) {
    case "SUCCESSFUL":
      return { status: "SUCCEEDED", providerTransactionId: body.financialTransactionId ?? null }
    case "FAILED":
    case "REJECTED":
    case "TIMEOUT": {
      const code = typeof body.reason === "string" ? body.reason : (body.reason?.code ?? body.status)
      return { status: "FAILED", reason: reasonText[code] ?? `MTN MoMo: ${code}` }
    }
    default:
      return { status: "PENDING" }
  }
}
