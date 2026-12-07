import { env } from "../../../config/env.ts"
import { AirtelMoneyProvider } from "./airtel-money.ts"
import { MtnMomoProvider } from "./mtn-momo.ts"
import type { MobileMoneyKey, MobileMoneyProvider } from "./types.ts"

let overrides: Partial<Record<MobileMoneyKey, MobileMoneyProvider | null>> | null = null
let built: Partial<Record<MobileMoneyKey, MobileMoneyProvider | null>> | null = null

function build() {
  const momo =
    env.MTN_MOMO_SUBSCRIPTION_KEY && env.MTN_MOMO_API_USER && env.MTN_MOMO_API_KEY
      ? new MtnMomoProvider({
          baseUrl: env.MTN_MOMO_BASE_URL,
          environment: env.MTN_MOMO_ENVIRONMENT,
          subscriptionKey: env.MTN_MOMO_SUBSCRIPTION_KEY,
          apiUser: env.MTN_MOMO_API_USER,
          apiKey: env.MTN_MOMO_API_KEY,
          currency: env.MTN_MOMO_CURRENCY,
          callbackUrl: env.PUBLIC_API_URL ? `${env.PUBLIC_API_URL}/api/v1/payments/callbacks/mtn` : undefined,
        })
      : null
  const airtel =
    env.AIRTEL_CLIENT_ID && env.AIRTEL_CLIENT_SECRET
      ? new AirtelMoneyProvider({ baseUrl: env.AIRTEL_BASE_URL, clientId: env.AIRTEL_CLIENT_ID, clientSecret: env.AIRTEL_CLIENT_SECRET, country: env.AIRTEL_COUNTRY, currency: env.AIRTEL_CURRENCY })
      : null
  return { MTN_MOMO: momo, AIRTEL_MONEY: airtel }
}

/** The configured provider, or null when its credentials aren't set. */
export function mobileMoney(key: MobileMoneyKey): MobileMoneyProvider | null {
  if (overrides && key in overrides) return overrides[key] ?? null
  built ??= build()
  return built[key] ?? null
}

/** Tests swap providers with fakes. */
export function setMobileMoneyProviders(p: Partial<Record<MobileMoneyKey, MobileMoneyProvider | null>> | null) {
  overrides = p
}

export interface BankDetails {
  bankName: string
  accountName: string
  accountNumber: string
  swift: string | null
}

let bankOverride: BankDetails | null | undefined
/** Bank account customers transfer to, from the environment. Null = bank transfer not offered. */
export function bankDetails(): BankDetails | null {
  if (bankOverride !== undefined) return bankOverride
  if (!env.BANK_NAME || !env.BANK_ACCOUNT_NAME || !env.BANK_ACCOUNT_NUMBER) return null
  return { bankName: env.BANK_NAME, accountName: env.BANK_ACCOUNT_NAME, accountNumber: env.BANK_ACCOUNT_NUMBER, swift: env.BANK_SWIFT ?? null }
}
export function setBankDetails(d: BankDetails | null | undefined) {
  bankOverride = d
}

let testOverride: boolean | undefined
/** Development "Test payment" (PAYMENTS_TEST_MODE). Never on in production: env.ts refuses to start. */
export function testPaymentsEnabled(): boolean {
  return testOverride ?? env.PAYMENTS_TEST_MODE
}
export function setTestPayments(on: boolean | undefined) {
  testOverride = on
}
