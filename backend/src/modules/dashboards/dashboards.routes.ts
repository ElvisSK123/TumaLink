import { Router } from "express"
import { authenticate } from "../../middleware/authenticate.ts"
import { requirePermission } from "../../middleware/authorize.ts"
import { requireAuthContext } from "../../lib/request.ts"
import * as dashboards from "./dashboards.service.ts"

export const dashboardsRouter = Router()
dashboardsRouter.use(authenticate)

dashboardsRouter.get("/customer", requirePermission("bookings:read-own"), async (req, res) => {
  res.json(await dashboards.customerDashboard(requireAuthContext(req).userId))
})

dashboardsRouter.get("/transport", requirePermission("vehicles:manage"), async (req, res) => {
  res.json(await dashboards.transportDashboard(requireAuthContext(req).userId))
})

dashboardsRouter.get("/driver", requirePermission("driver:self"), async (req, res) => {
  res.json(await dashboards.driverDashboard(requireAuthContext(req).userId))
})

dashboardsRouter.get("/supplier", requirePermission("materials:manage"), async (req, res) => {
  res.json(await dashboards.supplierDashboard(requireAuthContext(req).userId))
})
