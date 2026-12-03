import { z } from "zod"

const phone = z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use international format, e.g. +250788123456")

export const placeInput = z.object({
  addressLine: z.string().trim().min(3, "Enter the street, building or landmark").max(200),
  city: z.string().trim().min(2, "Enter the city or district").max(80),
  district: z.string().trim().max(80).optional(),
  countryCode: z.enum(["RW", "UG", "KE", "TZ", "BI", "CD"]).default("RW"),
  /** Set when the address was picked from map search; must come as a pair. */
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  placeId: z.string().trim().max(200).optional(),
}).refine((p) => (p.latitude === undefined) === (p.longitude === undefined), { message: "Latitude and longitude go together", path: ["latitude"] })

const when = z.coerce
  .date()
  .refine((d) => d.getTime() > Date.now() - 5 * 60_000, "Choose a time in the future")
  .refine((d) => d.getTime() < Date.now() + 180 * 86_400_000, "Bookings can be made up to 6 months ahead")

const common = {
  serviceKey: z.string().trim().min(3).max(60),
  dropoff: placeInput,
  scheduledFor: when.optional(),
  notes: z.string().trim().max(1000).optional(),
  pickupContactPhone: phone.optional(),
  dropoffContactPhone: phone.optional(),
}

export const createBookingSchema = z.discriminatedUnion("division", [
  z.object({
    division: z.literal("FREIGHT"),
    ...common,
    pickup: placeInput,
    cargoDescription: z.string().trim().min(3, "Describe the cargo").max(500),
    weightKg: z.coerce.number().int().min(1).max(60_000),
    volumeM3: z.coerce.number().positive().max(200).optional(),
    loadType: z.enum(["FULL_TRUCKLOAD", "PARTIAL_TRUCKLOAD"]),
    vehicleCategoryId: z.string().uuid(),
  }),
  z.object({
    division: z.literal("MATERIALS"),
    ...common,
    /** Required unless a supplier offer is chosen (then the supplier's site is the pickup). */
    pickup: placeInput.optional(),
    materialId: z.string().uuid().optional(),
    supplierMaterialId: z.string().uuid().optional(),
    quantity: z.coerce.number().positive().max(10_000).optional(),
    unit: z.enum(["CUBIC_METRE", "TONNE", "TRUCKLOAD"]).optional(),
    cargoDescription: z.string().trim().max(500).optional(),
    vehicleCategoryId: z.string().uuid().optional(),
  }),
  z.object({
    division: z.literal("MOVING"),
    ...common,
    pickup: placeInput,
    cargoDescription: z.string().trim().min(3, "List the main items to move").max(1000),
    vehicleCategoryId: z.string().uuid(),
    loadingHelpers: z.coerce.number().int().min(0).max(10).default(0),
  }),
])
export type CreateBookingInput = z.infer<typeof createBookingSchema>

export const listBookingsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum(["PENDING", "AWAITING_QUOTES", "QUOTED", "CONFIRMED", "DRIVER_ASSIGNED", "IN_TRANSIT", "DELIVERED", "COMPLETED", "CANCELLED", "DISPUTED"])
    .optional(),
  division: z.enum(["FREIGHT", "MATERIALS", "MOVING"]).optional(),
  search: z.string().trim().max(60).optional(),
})

export const cancelSchema = z.object({ reason: z.string().trim().min(3, "Tell us why you're cancelling").max(300) })
