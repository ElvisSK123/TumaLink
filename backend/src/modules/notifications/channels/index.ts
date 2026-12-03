import { env } from "../../../config/env.ts"
import { AfricasTalkingSmsProvider } from "./africas-talking.ts"
import { ResendEmailProvider } from "./resend.ts"
import type { EmailProvider, SmsProvider } from "./types.ts"

interface Providers {
  email: EmailProvider | null
  sms: SmsProvider | null
}
let built: Providers | null = null
let overrides: Partial<Providers> | null = null

function build(): Providers {
  const email = env.EMAIL_PROVIDER === "resend" && env.RESEND_API_KEY && env.EMAIL_FROM ? new ResendEmailProvider({ apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM }) : null
  const sms =
    env.SMS_PROVIDER === "africastalking" && env.AT_USERNAME && env.AT_API_KEY
      ? new AfricasTalkingSmsProvider({ baseUrl: env.AT_BASE_URL, username: env.AT_USERNAME, apiKey: env.AT_API_KEY, senderId: env.AT_SENDER_ID })
      : null
  return { email, sms }
}

/** The configured email sender, or null when email isn't set up. */
export function emailProvider(): EmailProvider | null {
  if (overrides && "email" in overrides) return overrides.email ?? null
  return (built ??= build()).email
}
/** The configured SMS sender, or null when SMS isn't set up. */
export function smsProvider(): SmsProvider | null {
  if (overrides && "sms" in overrides) return overrides.sms ?? null
  return (built ??= build()).sms
}
/** Tests swap providers with fakes. */
export function setChannelProviders(p: Partial<Providers> | null) {
  overrides = p
}
