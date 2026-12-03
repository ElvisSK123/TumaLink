import { describe, expect, it } from "vitest"
import { calculateCommission, Decimal, sumDecimals } from "./money.ts"

describe("calculateCommission", () => {
  it("splits an RWF price with no minor units", () => {
    const { commission, transporterEarning } = calculateCommission("250000", "8", 0)
    expect(commission.toString()).toBe("20000")
    expect(transporterEarning.toString()).toBe("230000")
  })

  it("rounds half up to the currency's minor units", () => {
    expect(calculateCommission("1005", "5", 0).commission.toString()).toBe("50") // 50.25
    expect(calculateCommission("1010", "5", 0).commission.toString()).toBe("51") // 50.5
    expect(calculateCommission("100.10", "12.5", 2).commission.toString()).toBe("12.51") // 12.5125
  })

  it("never loses money to floating point", () => {
    const { commission, transporterEarning } = calculateCommission("0.3", "33.33", 2)
    expect(commission.plus(transporterEarning).toString()).toBe("0.3")
  })

  it("rejects invalid rates and negative prices", () => {
    expect(() => calculateCommission("100", "101", 0)).toThrow(RangeError)
    expect(() => calculateCommission("100", "-1", 0)).toThrow(RangeError)
    expect(() => calculateCommission("-5", "8", 0)).toThrow(RangeError)
  })
})

describe("sumDecimals", () => {
  it("sums exactly and skips nulls", () => {
    expect(sumDecimals(["0.1", "0.2", null, new Decimal("0.3")]).toString()).toBe("0.6")
  })
})
