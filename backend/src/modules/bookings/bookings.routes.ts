import { Router } from "express"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requirePermission } from "../../middleware/authorize.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import { prisma } from "../../lib/prisma.ts"
import { cancelSchema, createBookingSchema, listBookingsQuery } from "./bookings.schemas.ts"
import * as bookings from "./bookings.service.ts"
import { acceptQuotation, rejectQuotation } from "../quotations/quotations.service.ts"

export const bookingsRouter = Router()
bookingsRouter.use(authenticate)
const id = z.string().uuid()

bookingsRouter.post("/", requirePermission("bookings:create"), async (req, res) => {
  const booking = await bookings.createBooking(requireAuthContext(req).userId, createBookingSchema.parse(req.body), clientMeta(req).ipAddress)
  res.status(201).json({ booking })
})

bookingsRouter.get("/", requirePermission("bookings:read-own"), async (req, res) => {
  res.json(await bookings.listCustomerBookings(requireAuthContext(req).userId, listBookingsQuery.parse(req.query)))
})

// Detail: access is decided per booking (customer, quoting transporter, supplier, driver or admin).
bookingsRouter.get("/:id", async (req, res) => {
  const { userId, roles } = requireAuthContext(req)
  res.json({ booking: await bookings.getBooking(userId, roles, id.parse(req.params.id)) })
})

bookingsRouter.post("/:id/cancel", requirePermission("bookings:create"), async (req, res) => {
  const { reason } = cancelSchema.parse(req.body)
  await bookings.cancelBooking(requireAuthContext(req).userId, id.parse(req.params.id), reason, clientMeta(req).ipAddress)
  res.status(204).end()
})

bookingsRouter.post("/:id/confirm-delivery", requirePermission("bookings:create"), async (req, res) => {
  await bookings.confirmDelivery(requireAuthContext(req).userId, id.parse(req.params.id), clientMeta(req).ipAddress)
  res.status(204).end()
})

bookingsRouter.post("/:id/quotations/:quotationId/accept", requirePermission("bookings:create"), async (req, res) => {
  res.json(await acceptQuotation(requireAuthContext(req).userId, id.parse(req.params.quotationId), clientMeta(req).ipAddress))
})

bookingsRouter.post("/:id/quotations/:quotationId/reject", requirePermission("bookings:create"), async (req, res) => {
  await rejectQuotation(requireAuthContext(req).userId, id.parse(req.params.quotationId), clientMeta(req).ipAddress)
  res.status(204).end()
})

/** Available supplier offers for a material — used by the Materials booking form. */
export const materialOffersRouter = Router()
materialOffersRouter.use(authenticate, requirePermission("bookings:create"))
materialOffersRouter.get("/", async (req, res) => {
  const { materialId } = z.object({ materialId: z.string().uuid() }).parse(req.query)
  const items = await prisma.supplierMaterial.findMany({
    where: { materialId, isAvailable: true, company: { verificationStatus: "VERIFIED" } },
    orderBy: { pricePerUnit: "asc" },
    select: {
      id: true, unit: true, pricePerUnit: true, currencyCode: true, minimumOrder: true, sourceSite: true,
      material: { select: { id: true, name: true } },
      company: { select: { id: true, legalName: true, tradingName: true, address: { select: { city: true } } } },
    },
  })
  res.json({ items })
})
