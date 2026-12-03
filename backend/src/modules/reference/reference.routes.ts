import { Router } from "express"
import { prisma } from "../../lib/prisma.ts"

/** Public reference data used by forms (no authentication needed). */
export const referenceRouter = Router()

referenceRouter.get("/", async (_req, res) => {
  const [countries, vehicleCategories, services, materials] = await Promise.all([
    prisma.country.findMany({ orderBy: { name: "asc" }, select: { code: true, name: true, currencyCode: true, timeZone: true, phonePrefix: true, isActive: true } }),
    prisma.vehicleCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, key: true, name: true, description: true, minCapacityKg: true, maxCapacityKg: true, divisions: true } }),
    prisma.service.findMany({ where: { isActive: true }, orderBy: [{ division: "asc" }, { name: "asc" }], select: { id: true, key: true, division: true, name: true, description: true } }),
    prisma.material.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, key: true, name: true, defaultUnit: true } }),
  ])
  res.set("Cache-Control", "public, max-age=300")
  res.json({ countries, vehicleCategories, services, materials })
})
