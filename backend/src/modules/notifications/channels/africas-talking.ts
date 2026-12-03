import { DeliveryError, type OutgoingSms, type SendResult, type SmsProvider } from "./types.ts"

/**
 * SMS through Africa's Talking (covers MTN and Airtel Rwanda).
 * Live: https://api.africastalking.com, sandbox: https://api.sandbox.africastalking.com (username "sandbox").
 */
export class AfricasTalkingSmsProvider implements SmsProvider {
  readonly name = "africastalking"
  private readonly cfg: { baseUrl: string; username: string; apiKey: string; senderId?: string }
  private readonly fetchImpl: typeof fetch
  constructor(cfg: { baseUrl: string; username: string; apiKey: string; senderId?: string }, fetchImpl: typeof fetch = fetch) {
    this.cfg = cfg
    this.fetchImpl = fetchImpl
  }

  async send(message: OutgoingSms): Promise<SendResult> {
    const form = new URLSearchParams({ username: this.cfg.username, to: message.to, message: message.text })
    if (this.cfg.senderId) form.set("from", this.cfg.senderId)
    let res: Response
    try {
      res = await this.fetchImpl(`${this.cfg.baseUrl.replace(/\/$/, "")}/version1/messaging`, {
        method: "POST",
        headers: { apiKey: this.cfg.apiKey, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body: form,
        signal: AbortSignal.timeout(15_000),
      })
    } catch (err) {
      throw new DeliveryError(`Africa's Talking unreachable: ${err instanceof Error ? err.message : String(err)}`, false)
    }
    const text = await res.text()
    if (!res.ok) throw new DeliveryError(`Africa's Talking ${res.status}: ${text.slice(0, 200) || "request failed"}`, false)
    let parsed: { SMSMessageData?: { Message?: string; Recipients?: { statusCode?: number; status?: string; messageId?: string }[] } }
    try {
      parsed = JSON.parse(text)
    } catch {
      throw new DeliveryError(`Africa's Talking answered with something unexpected: ${text.slice(0, 200)}`, false)
    }
    const recipient = parsed.SMSMessageData?.Recipients?.[0]
    if (!recipient) throw new DeliveryError(`Africa's Talking didn't accept the message: ${parsed.SMSMessageData?.Message ?? "no recipient in reply"}`, false)
    return toAtResult(recipient)
  }
}

/** Africa's Talking per-recipient status codes. 100–102 = accepted; the rest are failures. */
export function toAtResult(r: { statusCode?: number; status?: string; messageId?: string }): SendResult {
  const code = r.statusCode ?? 0
  if (code >= 100 && code <= 102) return { providerMessageId: r.messageId && r.messageId !== "None" ? r.messageId : null }
  const permanent = [403, 404, 406].includes(code) // invalid number, unsupported number type, blacklisted
  throw new DeliveryError(`Africa's Talking: ${r.status ?? "failed"} (${code})`, permanent)
}
