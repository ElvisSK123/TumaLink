import { Router } from "express"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requirePermission } from "../../middleware/authorize.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import * as quotations from "./quotations.service.ts"

export const quotationsRouter = Router()
quotationsRouter.use(authenticate, requirePermission("quotations:submit"))

const amount = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,15}(\.\d{1,2})?$/, "Enter an amount, e.g. 250000"))
  .refine((v) => Number(v) > 0, "The amount must be more than zero")

quotationsRouter.get("/requests", async (req, res) => {
  res.json(await quotations.openRequests(requireAuthContext(req).userId))
})

quotationsRouter.get("/", async (req, res) => {
  res.json(await quotations.myQuotations(requireAuthContext(req).userId))
})

quotationsRouter.post("/", async (req, res) => {
  const body = z
    .object({
      bookingId: z.string().uuid(),
      amount,
      validUntil: z.coerce.date().refine((d) => d.getTime() > Date.now(), "Choose a future date"),
      message: z.string().trim().max(500).optional(),
      vehicleId: z.string().uuid().optional(),
      isReturnLoad: z.boolean().optional(),
    })
    .parse(req.body)
  const { bookingId, ...input } = body
  res.status(201).json({ quotation: await quotations.submitQuotation(requireAuthContext(req).userId, bookingId, input, clientMeta(req).ipAddress) })
})

quotationsRouter.post("/:id/withdraw", async (req, res) => {
  await quotations.withdrawQuotation(requireAuthContext(req).userId, z.string().uuid().parse(req.params.id), clientMeta(req).ipAddress)
  res.status(204).end()
})
