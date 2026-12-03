import { Router } from "express"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requirePermission } from "../../middleware/authorize.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { requireManagedCompany } from "./company-access.ts"

export const companiesRouter = Router()
companiesRouter.use(authenticate)

const companySelect = {
  id: true,
  type: true,
  legalName: true,
  tradingName: true,
  registrationNumber: true,
  countryCode: true,
  phone: true,
  email: true,
  verificationStatus: true,
  verificationNote: true,
  verifiedAt: true,
  createdAt: true,
  address: { select: { addressLine: true, city: true, district: true, latitude: true, longitude: true } },
} as const

companiesRouter.get("/mine", async (req, res) => {
  const { userId } = requireAuthContext(req)
  const memberships = await prisma.companyMember.findMany({
    where: { userId },
    select: { role: true, company: { select: companySelect } },
    orderBy: { createdAt: "asc" },
  })
  res.json({ items: memberships.map((m) => ({ ...m.company, memberRole: m.role })) })
})

const updateSchema = z
  .object({
    tradingName: z.string().trim().min(2).max(160).nullable(),
    phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/),
    email: z.string().trim().toLowerCase().email().nullable(),
    city: z.string().trim().min(2).max(80),
    district: z.string().trim().max(80).nullable(),
    addressLine: z.string().trim().min(2).max(200),
    latitude: z.coerce.number().min(-90).max(90).nullable(),
    longitude: z.coerce.number().min(-180).max(180).nullable(),
    placeId: z.string().trim().max(200).nullable(),
  })
  .partial()

companiesRouter.patch("/:companyId", requirePermission("company:manage"), async (req, res) => {
  const { userId } = requireAuthContext(req)
  const companyId = z.string().uuid().parse(req.params.companyId)
  const company = await requireManagedCompany(userId, ["TRANSPORT_COMPANY", "OWNER_OPERATOR", "MATERIAL_SUPPLIER"], companyId)
  const input = updateSchema.parse(req.body)

  const updated = await prisma.$transaction(async (tx) => {
    if (input.city || input.district !== undefined || input.addressLine || input.latitude !== undefined) {
      const addressData = {
        ...(input.city ? { city: input.city } : {}),
        ...(input.district !== undefined ? { district: input.district } : {}),
        ...(input.addressLine ? { addressLine: input.addressLine } : {}),
        ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
        ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
        ...(input.placeId !== undefined ? { placeId: input.placeId } : {}),
      }
      if (company.addressId) await tx.location.update({ where: { id: company.addressId }, data: addressData })
      else {
        const loc = await tx.location.create({
          data: { addressLine: input.addressLine ?? input.city ?? "", city: input.city ?? null, countryCode: company.countryCode },
        })
        await tx.company.update({ where: { id: company.id }, data: { addressId: loc.id } })
      }
    }
    return tx.company.update({
      where: { id: company.id },
      data: {
        ...(input.tradingName !== undefined ? { tradingName: input.tradingName } : {}),
        ...(input.phone ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
      },
      select: companySelect,
    })
  })
  await audit({ actorId: userId, action: "company.update", entityType: "Company", entityId: company.id, ipAddress: clientMeta(req).ipAddress })
  res.json({ company: updated })
})
