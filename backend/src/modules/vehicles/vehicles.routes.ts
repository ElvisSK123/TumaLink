import { Router } from "express"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requirePermission } from "../../middleware/authorize.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import { assignDriverInput, availabilityInput, vehicleInput, vehicleUpdate } from "./vehicles.schemas.ts"
import * as vehicles from "./vehicles.service.ts"

export const vehiclesRouter = Router()
vehiclesRouter.use(authenticate, requirePermission("vehicles:manage"))

const idParam = z.string().uuid()

vehiclesRouter.get("/", async (req, res) => {
  res.json(await vehicles.listVehicles(requireAuthContext(req).userId))
})

vehiclesRouter.post("/", async (req, res) => {
  const vehicle = await vehicles.createVehicle(requireAuthContext(req).userId, vehicleInput.parse(req.body), clientMeta(req).ipAddress)
  res.status(201).json({ vehicle })
})

vehiclesRouter.patch("/:id", async (req, res) => {
  const vehicle = await vehicles.updateVehicle(requireAuthContext(req).userId, idParam.parse(req.params.id), vehicleUpdate.parse(req.body), clientMeta(req).ipAddress)
  res.json({ vehicle })
})

vehiclesRouter.patch("/:id/availability", async (req, res) => {
  const { availability } = availabilityInput.parse(req.body)
  res.json({ vehicle: await vehicles.setAvailability(requireAuthContext(req).userId, idParam.parse(req.params.id), availability) })
})

vehiclesRouter.put("/:id/driver", async (req, res) => {
  const { driverId } = assignDriverInput.parse(req.body)
  res.json({ vehicle: await vehicles.assignDriver(requireAuthContext(req).userId, idParam.parse(req.params.id), driverId, clientMeta(req).ipAddress) })
})
