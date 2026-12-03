/** Mobile-money collection providers (MTN MoMo, Airtel Money). Amounts are decimal strings. */
export type MobileMoneyKey = "MTN_MOMO" | "AIRTEL_MONEY"

export interface CollectionRequest {
  /** Our unique id for this attempt (UUID); becomes the provider reference. */
  requestId: string
  /** Human reference shown to the payer, e.g. TLP-2612-000001 */
  reference: string
  amount: string
  currency: string
  /** International format, e.g. +250788123456 */
  phone: string
  description: string
}

export type CollectionStatus =
  | { status: "PENDING" }
  | { status: "SUCCEEDED"; providerTransactionId: string | null }
  | { status: "FAILED"; reason: string }

export interface MobileMoneyProvider {
  readonly key: MobileMoneyKey
  readonly label: string
  /** True when the provider is a test environment (no real money). */
  readonly isSandbox: boolean
  /** Asks the provider to prompt the payer's phone. Resolves once the request is accepted (not paid). */
  requestPayment(req: CollectionRequest): Promise<void>
  /** Authoritative status straight from the provider. */
  getStatus(requestId: string): Promise<CollectionStatus>
}
