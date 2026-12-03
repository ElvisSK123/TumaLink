import { DeliveryError, type EmailProvider, type OutgoingEmail, type SendResult } from "./types.ts"

/** Email through Resend (resend.com). Docs: POST https://api.resend.com/emails */
export class ResendEmailProvider implements EmailProvider {
  readonly name = "resend"
  private readonly apiKey: string
  private readonly from: string
  private readonly fetchImpl: typeof fetch
  constructor(cfg: { apiKey: string; from: string }, fetchImpl: typeof fetch = fetch) {
    this.apiKey = cfg.apiKey
    this.from = cfg.from
    this.fetchImpl = fetchImpl
  }

  async send(message: OutgoingEmail): Promise<SendResult> {
    let res: Response
    try {
      res = await this.fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: this.from, to: [message.to], subject: message.subject, text: message.text, html: message.html }),
        signal: AbortSignal.timeout(15_000),
      })
    } catch (err) {
      throw new DeliveryError(`Resend unreachable: ${err instanceof Error ? err.message : String(err)}`, false)
    }
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string }
    if (res.ok) return { providerMessageId: body.id ?? null }
    const detail = `Resend ${res.status}: ${body.message ?? body.name ?? "request failed"}`
    // 422 = the message itself is invalid (e.g. bad address); retrying won't help.
    // 401/403 (key/domain set-up), 429 (rate limit) and 5xx can recover, so retry later.
    throw new DeliveryError(detail, res.status === 422 || res.status === 400)
  }
}
