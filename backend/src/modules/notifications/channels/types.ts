/** A message on its way to one person. */
export interface OutgoingEmail {
  to: string
  subject: string
  text: string
  html: string
}
export interface OutgoingSms {
  to: string // E.164, e.g. +250788123456
  text: string
}

export interface SendResult {
  providerMessageId: string | null
}

export interface EmailProvider {
  readonly name: string
  send(message: OutgoingEmail): Promise<SendResult>
}
export interface SmsProvider {
  readonly name: string
  send(message: OutgoingSms): Promise<SendResult>
}

/**
 * Thrown when a provider refuses a message. `permanent` means retrying won't help
 * (invalid address, blacklisted number); otherwise the worker tries again later.
 */
export class DeliveryError extends Error {
  readonly permanent: boolean
  constructor(message: string, permanent: boolean) {
    super(message)
    this.name = "DeliveryError"
    this.permanent = permanent
  }
}
