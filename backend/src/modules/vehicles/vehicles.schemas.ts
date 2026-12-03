import { z } from "zod"

const year = new Date().getFullYear()

export const vehicleInput = z.object({
  categoryId: z.string().uuid(),
  registrationNumber: z
    .string()
    .trim()
    .toUpperCase()
    .transform((v) => v.replace(/\s+/g, " "))
    .pipe(z.string().min(4).max(15).regex(/^[A-Z0-9 -]+$/, "Letters, digits, spaces and dashes only")),
  make: z.string().trim().min(2).max(60),
  model: z.string().trim().min(1).max(60),
  manufactureYear: z.coerce.number().int().min(1970).max(year + 1),
  capacityKg: z.coerce.number().int().min(100).max(80_000),
  volumeM3: z.coerce.number().positive().max(200).nullable().optional(),
  insuranceProvider: z.string().trim().max(80).nullable().optional(),
  insurancePolicyNumber: z.string().trim().max(60).nullable().optional(),
  insuranceExpiresAt: z.coerce.date().nullable().optional(),
  transportAuthorization: z.string().trim().max(60).nullable().optional(),
  authorizationExpiresAt: z.coerce.date().nullable().optional(),
})

export const vehicleUpdate = vehicleInput.partial()

export const availabilityInput = z.object({
  availability: z.enum(["AVAILABLE", "MAINTENANCE", "INACTIVE"]),
})

export const assignDriverInput = z.object({ driverId: z.string().uuid().nullable() })

/** Changing these fields means the vehicle must be re-verified. */
export const VERIFIED_FIELDS = ["registrationNumber", "categoryId", "capacityKg", "make", "model", "manufactureYear", "insurancePolicyNumber", "transportAuthorization"] as const
