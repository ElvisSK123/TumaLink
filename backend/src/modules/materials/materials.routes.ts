import { Router } from "express"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requirePermission } from "../../middleware/authorize.ts"
import { conflict, notFound } from "../../lib/errors.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { requireManagedCompany } from "../companies/company-access.ts"

/** Supplier price list: which materials a supplier sells, in which unit, at what price. */
export const supplierMaterialsRouter = Router()
supplierMaterialsRouter.use(authenticate, requirePermission("materials:manage"))

const money = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,15}(\.\d{1,2})?$/, "Enter an amount with at most 2 decimals"))

const itemInput = z.object({
  materialId: z.string().uuid(),
  unit: z.enum(["CUBIC_METRE", "TONNE", "TRUCKLOAD"]),
  pricePerUnit: money,
  minimumOrder: money.optional(),
  isAvailable: z.boolean().optional(),
  sourceSite: z.string().trim().max(120).nullable().optional(),
})

const select = {
  id: true,
  unit: true,
  pricePerUnit: true,
  currencyCode: true,
  minimumOrder: true,
  isAvailable: true,
  sourceSite: true,
  updatedAt: true,
  material: { select: { id: true, key: true, name: true } },
} as const

async function supplierCompany(userId: string) {
  const company = await requireManagedCompany(userId, ["MATERIAL_SUPPLIER"])
  const country = await prisma.country.findUniqueOrThrow({ where: { code: company.countryCode }, select: { currencyCode: true } })
  return { company, currencyCode: country.currencyCode }
}

supplierMaterialsRouter.get("/", async (req, res) => {
  const { company } = await supplierCompany(requireAuthContext(req).userId)
  const items = await prisma.supplierMaterial.findMany({ where: { companyId: company.id }, select, orderBy: { material: { name: "asc" } } })
  res.json({ companyId: company.id, items })
})

supplierMaterialsRouter.post("/", async (req, res) => {
  const { userId } = requireAuthContext(req)
  const { company, currencyCode } = await supplierCompany(userId)
  const input = itemInput.parse(req.body)
  const material = await prisma.material.findFirst({ where: { id: input.materialId, isActive: true } })
  if (!material) throw notFound("Material")
  const exists = await prisma.supplierMaterial.findFirst({ where: { companyId: company.id, materialId: input.materialId, unit: input.unit } })
  if (exists) throw conflict(`${material.name} is already in your price list for this unit`)
  const item = await prisma.supplierMaterial.create({ data: { ...input, companyId: company.id, currencyCode }, select })
  await audit({ actorId: userId, action: "supplier_material.create", entityType: "SupplierMaterial", entityId: item.id, ipAddress: clientMeta(req).ipAddress })
  res.status(201).json({ item })
})

supplierMaterialsRouter.patch("/:id", async (req, res) => {
  const { userId } = requireAuthContext(req)
  const { company } = await supplierCompany(userId)
  const id = z.string().uuid().parse(req.params.id)
  const input = itemInput.omit({ materialId: true, unit: true }).partial().parse(req.body)
  const found = await prisma.supplierMaterial.findFirst({ where: { id, companyId: company.id }, select: { id: true } })
  if (!found) throw notFound("Price list item")
  const item = await prisma.supplierMaterial.update({ where: { id }, data: input, select })
  await audit({ actorId: userId, action: "supplier_material.update", entityType: "SupplierMaterial", entityId: id, metadata: input, ipAddress: clientMeta(req).ipAddress })
  res.json({ item })
})

supplierMaterialsRouter.delete("/:id", async (req, res) => {
  const { userId } = requireAuthContext(req)
  const { company } = await supplierCompany(userId)
  const id = z.string().uuid().parse(req.params.id)
  const deleted = await prisma.supplierMaterial.deleteMany({ where: { id, companyId: company.id } })
  if (deleted.count === 0) throw notFound("Price list item")
  await audit({ actorId: userId, action: "supplier_material.delete", entityType: "SupplierMaterial", entityId: id, ipAddress: clientMeta(req).ipAddress })
  res.status(204).end()
})
