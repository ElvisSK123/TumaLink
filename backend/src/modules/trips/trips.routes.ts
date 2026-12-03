import { Router } from "express"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requirePermission } from "../../middleware/authorize.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import * as trips from "./trips.service.ts"
import { fleetPositions, recordLocation, tripTrack } from "../tracking/tracking.service.ts"
import { TRANSPORT_TYPES, requireManagedCompany } from "../companies/company-access.ts"

export const tripsRouter = Router()
tripsRouter.use(authenticate)

// ── Transport company / truck owner ──
tripsRouter.get("/dispatch", requirePermission("trips:dispatch"), async (req, res) => {
  res.json(await trips.dispatchBoard(requireAuthContext(req).userId))
})

tripsRouter.post("/dispatch", requirePermission("trips:dispatch"), async (req, res) => {
  const { bookingId, vehicleId, driverId } = z.object({ bookingId: z.string().uuid(), vehicleId: z.string().uuid(), driverId: z.string().uuid() }).parse(req.body)
  res.status(201).json({ trip: await trips.dispatch(requireAuthContext(req).userId, bookingId, { vehicleId, driverId }, clientMeta(req).ipAddress) })
})

// ── Driver ──
tripsRouter.get("/mine", requirePermission("trips:operate"), async (req, res) => {
  res.json(await trips.driverTrips(requireAuthContext(req).userId))
})

tripsRouter.post("/:id/progress", requirePermission("trips:operate"), async (req, res) => {
  const input = z
    .object({
      status: z.enum(["EN_ROUTE_TO_PICKUP", "LOADING", "IN_TRANSIT", "DELIVERED"]),
      note: z.string().trim().max(300).optional(),
      deliveredQuantity: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/).optional(),
    })
    .parse(req.body)
  res.json(await trips.advanceTrip(requireAuthContext(req).userId, z.string().uuid().parse(req.params.id), input, clientMeta(req).ipAddress))
})

// ── Live tracking (REST side; Socket.IO pushes the same data in real time) ──
tripsRouter.get("/fleet/live", requirePermission("trips:dispatch"), async (req, res) => {
  const company = await requireManagedCompany(requireAuthContext(req).userId, TRANSPORT_TYPES)
  res.json({ items: await fleetPositions(company.id) })
})

tripsRouter.get("/:id/track", async (req, res) => {
  const { userId, roles } = requireAuthContext(req)
  res.json(await tripTrack(userId, roles, z.string().uuid().parse(req.params.id)))
})

/** Fallback for drivers when the socket isn't connected (e.g. flaky mobile data). */
tripsRouter.post("/:id/location", requirePermission("trips:operate"), async (req, res) => {
  const point = z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracyMeters: z.number().min(0).max(100_000).optional(),
      speedKph: z.number().min(0).max(300).optional(),
      heading: z.number().min(0).max(360).optional(),
    })
    .parse(req.body)
  res.json(await recordLocation(requireAuthContext(req).userId, z.string().uuid().parse(req.params.id), point))
})
