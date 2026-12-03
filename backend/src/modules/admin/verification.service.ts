import { notFound } from "../../lib/errors.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { notify, notifyCompany } from "../notifications/notifications.service.ts"
import { documentSelect, REQUIRED_TYPES } from "../documents/documents.service.ts"

export type VerifiableKind = "company" | "vehicle" | "driver"
export type Decision = "VERIFIED" | "REJECTED"

export async function verificationQueue() {
  const [companies, vehicles, drivers] = await Promise.all([
    prisma.company.findMany({
      where: { verificationStatus: "PENDING" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, type: true, legalName: true, tradingName: true, registrationNumber: true, phone: true, email: true, createdAt: true,
        address: { select: { city: true } },
        members: { where: { role: "OWNER" }, select: { user: { select: { fullName: true, email: true } } } },
        documents: { where: { vehicleId: null, driverId: null }, orderBy: { createdAt: "desc" }, select: documentSelect },
      },
    }),
    prisma.vehicle.findMany({
      where: { verificationStatus: "PENDING" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, registrationNumber: true, make: true, model: true, manufactureYear: true, capacityKg: true,
        insuranceProvider: true, insurancePolicyNumber: true, insuranceExpiresAt: true, transportAuthorization: true, createdAt: true,
        category: { select: { name: true } },
        company: { select: { id: true, legalName: true, tradingName: true, verificationStatus: true } },
        documents: { orderBy: { createdAt: "desc" }, select: documentSelect },
      },
    }),
    prisma.driver.findMany({
      where: { verificationStatus: "PENDING" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, licenceNumber: true, licenceCategories: true, licenceExpiresAt: true, nationalIdNumber: true, createdAt: true,
        user: { select: { fullName: true, email: true, phone: true } },
        company: { select: { legalName: true, tradingName: true } },
        documents: { orderBy: { createdAt: "desc" }, select: documentSelect },
      },
    }),
  ])
  return { companies, vehicles, drivers, required: REQUIRED_TYPES }
}

const label = { VERIFIED: "approved", REJECTED: "rejected" } as const

export async function decide(kind: VerifiableKind, id: string, decision: Decision, note: string | null, adminId: string, ip: string | null) {
  const now = new Date()
  return prisma.$transaction(async (tx) => {
    if (kind === "company") {
      const company = await tx.company.findUnique({ where: { id }, select: { id: true, legalName: true } })
      if (!company) throw notFound("Company")
      await tx.company.update({ where: { id }, data: { verificationStatus: decision, verificationNote: note, verifiedAt: decision === "VERIFIED" ? now : null, verifiedById: adminId } })
      await notifyCompany(id, { type: `company.${decision.toLowerCase()}`, title: `Company ${label[decision]}`, body: note ?? `${company.legalName} was ${label[decision]} by TumaLink.` }, tx)
    } else if (kind === "vehicle") {
      const vehicle = await tx.vehicle.findUnique({ where: { id }, select: { id: true, companyId: true, registrationNumber: true } })
      if (!vehicle) throw notFound("Vehicle")
      await tx.vehicle.update({ where: { id }, data: { verificationStatus: decision, verificationNote: note } })
      await notifyCompany(vehicle.companyId, { type: `vehicle.${decision.toLowerCase()}`, title: `Vehicle ${vehicle.registrationNumber} ${label[decision]}`, body: note ?? `Vehicle ${vehicle.registrationNumber} was ${label[decision]}.`, data: { vehicleId: id } }, tx)
    } else {
      const driver = await tx.driver.findUnique({ where: { id }, select: { id: true, userId: true } })
      if (!driver) throw notFound("Driver")
      await tx.driver.update({ where: { id }, data: { verificationStatus: decision, verificationNote: note, ...(decision === "REJECTED" ? { status: "OFF_DUTY" } : {}) } })
      await notify({ userId: driver.userId, type: `driver.${decision.toLowerCase()}`, title: `Driver profile ${label[decision]}`, body: note ?? `Your driver profile was ${label[decision]}.` }, tx)
    }
    await audit({ actorId: adminId, action: `${kind}.verification`, entityType: kind, entityId: id, metadata: { decision, note }, ipAddress: ip }, tx)
    return { id, kind, decision }
  })
}
