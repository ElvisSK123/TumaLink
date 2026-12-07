import { Router } from "express"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requirePermission } from "../../middleware/authorize.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import { driverLicence } from "../auth/auth.schemas.ts"

const newDriver = driverLicence.extend({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use international format, e.g. +250788123456"),
})
import * as drivers from "./drivers.service.ts"

export const driversRouter = Router()
driversRouter.use(authenticate)

// ── Driver's own profile ──
driversRouter.get("/me", requirePermission("driver:self"), async (req, res) => {
  res.json({ driver: await drivers.getOwnDriverProfile(requireAuthContext(req).userId) })
})

driversRouter.patch("/me/status", requirePermission("driver:self"), async (req, res) => {
  const { status } = z.object({ status: z.enum(["AVAILABLE", "OFF_DUTY"]) }).parse(req.body)
  res.json({ driver: await drivers.setOwnStatus(requireAuthContext(req).userId, status) })
})

driversRouter.patch("/me/licence", requirePermission("driver:self"), async (req, res) => {
  const input = driverLicence.omit({ nationalIdNumber: true }).partial().parse(req.body)
  res.json({ driver: await drivers.updateOwnLicence(requireAuthContext(req).userId, input, clientMeta(req).ipAddress) })
})

// ── Company / truck owner managing drivers ──
driversRouter.get("/", requirePermission("drivers:manage"), async (req, res) => {
  res.json(await drivers.listCompanyDrivers(requireAuthContext(req).userId))
})

driversRouter.post("/", requirePermission("drivers:manage"), async (req, res) => {
  const input = newDriver.parse(req.body)
  res.status(201).json(await drivers.addDriver(requireAuthContext(req).userId, input, clientMeta(req).ipAddress))
})

driversRouter.post("/:id/setup-link", requirePermission("drivers:manage"), async (req, res) => {
  res.json({ setupLink: await drivers.reissueSetupLink(requireAuthContext(req).userId, z.string().uuid().parse(req.params.id), clientMeta(req).ipAddress) })
})

driversRouter.post("/link", requirePermission("drivers:manage"), async (req, res) => {
  const { email } = z.object({ email: z.string().trim().toLowerCase().email() }).parse(req.body)
  res.status(201).json({ driver: await drivers.linkDriver(requireAuthContext(req).userId, email, clientMeta(req).ipAddress) })
})

driversRouter.delete("/:id/link", requirePermission("drivers:manage"), async (req, res) => {
  await drivers.unlinkDriver(requireAuthContext(req).userId, z.string().uuid().parse(req.params.id), clientMeta(req).ipAddress)
  res.status(204).end()
})
