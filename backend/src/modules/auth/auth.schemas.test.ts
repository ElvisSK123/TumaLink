import { describe, expect, it } from "vitest"
import { registerSchema } from "./auth.schemas.ts"

const base = { fullName: "Aline Uwase", email: "Aline@Example.com ", phone: "+250788123456", password: "strongpass123" }

describe("registerSchema", () => {
  it("accepts a customer and normalises the email", () => {
    const parsed = registerSchema.parse({ accountType: "CUSTOMER", ...base })
    expect(parsed.email).toBe("aline@example.com")
  })

  it("requires company details for transport companies", () => {
    expect(registerSchema.safeParse({ accountType: "TRANSPORT_COMPANY", ...base }).success).toBe(false)
    expect(
      registerSchema.safeParse({
        accountType: "TRANSPORT_COMPANY",
        ...base,
        company: { legalName: "Inzira Logistics Ltd", registrationNumber: "108123456", phone: "+250788000111", city: "Kigali" },
      }).success,
    ).toBe(true)
  })

  it("doesn't let drivers sign up themselves", () => {
    const valid = { licenceNumber: "RW123456", licenceCategories: ["C"], licenceExpiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString() }
    expect(registerSchema.safeParse({ accountType: "DRIVER", ...base, driver: valid }).success).toBe(false)
  })

  it("requires a valid, unexpired licence for truck owners who drive", () => {
    const business = { city: "Kigali" }
    const expired = { licenceNumber: "RW123456", licenceCategories: ["C"], licenceExpiresAt: "2020-01-01" }
    expect(registerSchema.safeParse({ accountType: "TRUCK_OWNER", ...base, business, driver: expired }).success).toBe(false)
    const valid = { ...expired, licenceExpiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString() }
    expect(registerSchema.safeParse({ accountType: "TRUCK_OWNER", ...base, business, driver: valid }).success).toBe(true)
  })

  it("rejects weak passwords and local phone formats", () => {
    expect(registerSchema.safeParse({ accountType: "CUSTOMER", ...base, password: "short" }).success).toBe(false)
    expect(registerSchema.safeParse({ accountType: "CUSTOMER", ...base, password: "onlyletterslong" }).success).toBe(false)
    expect(registerSchema.safeParse({ accountType: "CUSTOMER", ...base, phone: "0788123456" }).success).toBe(false)
  })

  it("does not allow self-registration as an administrator", () => {
    expect(registerSchema.safeParse({ accountType: "PLATFORM_ADMIN", ...base }).success).toBe(false)
  })
})
