import { Prisma } from "../generated/prisma/client.ts"

export const Decimal = Prisma.Decimal
export type Decimal = Prisma.Decimal
type DecimalInput = Prisma.Decimal | string | number

/** Rounds to the currency's minor units (RWF has 0, KES has 2) using half-up rounding. */
export function roundMoney(value: Decimal, minorUnits: number): Decimal {
  return value.toDecimalPlaces(minorUnits, Decimal.ROUND_HALF_UP)
}

/** Splits an agreed price into platform commission and transporter earning. ratePercent is e.g. 8 for 8%. */
export function calculateCommission(agreedPrice: DecimalInput, ratePercent: DecimalInput, minorUnits: number) {
  const price = new Decimal(agreedPrice)
  const rate = new Decimal(ratePercent)
  if (price.isNegative()) throw new RangeError("Price cannot be negative")
  if (rate.isNegative() || rate.greaterThan(100)) throw new RangeError("Commission rate must be between 0 and 100")
  const commission = roundMoney(price.mul(rate).div(100), minorUnits)
  return { commission, transporterEarning: price.minus(commission) }
}

export function sumDecimals(values: (DecimalInput | null | undefined)[]): Decimal {
  return values.reduce<Decimal>((acc, v) => (v == null ? acc : acc.plus(v)), new Decimal(0))
}
