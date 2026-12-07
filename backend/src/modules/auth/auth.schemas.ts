import { z } from "zod"

const phone = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, "Use international format, e.g. +250788123456")

export const password = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128, "Use at most 128 characters")
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Include at least one letter and one number")

const futureDate = z.coerce.date().refine((d) => d.getTime() > Date.now(), "Must be a future date")

const base = {
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  phone,
  password,
}

const companyDetails = z.object({
  legalName: z.string().trim().min(2).max(160),
  registrationNumber: z.string().trim().min(3).max(40),
  phone,
  email: z.string().trim().toLowerCase().email().max(254).optional(),
  city: z.string().trim().min(2).max(80),
})

export const driverLicence = z.object({
  licenceNumber: z.string().trim().min(4).max(40),
  licenceCategories: z.array(z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,3}$/)).min(1).max(8),
  licenceExpiresAt: futureDate,
  nationalIdNumber: z.string().trim().min(6).max(30).optional(),
})

export const registerSchema = z.discriminatedUnion("accountType", [
  z.object({ accountType: z.literal("CUSTOMER"), ...base }),
  z.object({ accountType: z.literal("TRANSPORT_COMPANY"), ...base, company: companyDetails }),
  z.object({
    accountType: z.literal("TRUCK_OWNER"),
    ...base,
    business: z.object({
      tradingName: z.string().trim().min(2).max(160).optional(),
      registrationNumber: z.string().trim().min(3).max(40).optional(),
      city: z.string().trim().min(2).max(80),
    }),
    driver: driverLicence.optional(),
  }),
  z.object({ accountType: z.literal("SUPPLIER"), ...base, company: companyDetails }),
])

// Drivers don't sign up themselves: their transport company or truck owner adds them (see drivers module).

export type RegisterInput = z.infer<typeof registerSchema>

export const passwordSetupSchema = z.object({ token: z.string().min(20).max(200), password })

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
})
