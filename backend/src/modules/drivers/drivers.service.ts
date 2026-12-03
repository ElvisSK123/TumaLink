import { conflict, notFound } from "../../lib/errors.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { TRANSPORT_TYPES, requireManagedCompany } from "../companies/company-access.ts"
import { notify } from "../notifications/notifications.service.ts"

export const driverSelect = {
  id: true,
  licenceNumber: true,
  licenceCategories: true,
  licenceExpiresAt: true,
  status: true,
  verificationStatus: true,
  verificationNote: true,
  createdAt: true,
  user: { select: { id: true, fullName: true, email: true, phone: true } },
  assignedVehicle: { select: { id: true, registrationNumber: true, make: true, model: true } },
} as const

export async function listCompanyDrivers(userId: string) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const items = await prisma.driver.findMany({ where: { companyId: company.id }, select: driverSelect, orderBy: { createdAt: "desc" } })
  return { companyId: company.id, items }
}

/** Links a driver who already has a TumaLink driver account to the manager's company. */
export async function linkDriver(userId: string, email: string, ip: string | null) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const driver = await prisma.driver.findFirst({ where: { user: { email } }, select: { id: true, companyId: true, userId: true } })
  if (!driver) throw notFound("No driver account uses this email. Ask the driver to register as a driver first.")
  if (driver.companyId === company.id) throw conflict("This driver is already part of your company")
  if (driver.companyId) throw conflict("This driver already works with another company")

  const linked = await prisma.$transaction(async (tx) => {
    const d = await tx.driver.update({ where: { id: driver.id }, data: { companyId: company.id }, select: driverSelect })
    await notify(
      { userId: driver.userId, type: "driver.linked", title: "You've joined a company", body: `${company.tradingName ?? company.legalName} added you as a driver.`, data: { companyId: company.id } },
      tx,
    )
    await audit({ actorId: userId, action: "driver.link", entityType: "Driver", entityId: driver.id, metadata: { companyId: company.id }, ipAddress: ip }, tx)
    return d
  })
  return linked
}

export async function unlinkDriver(userId: string, driverId: string, ip: string | null) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const driver = await prisma.driver.findFirst({ where: { id: driverId, companyId: company.id }, select: { id: true, status: true, userId: true } })
  if (!driver) throw notFound("Driver")
  if (driver.status === "ON_TRIP") throw conflict("This driver is on a trip. Finish the trip first.")
  if (driver.userId === userId) throw conflict("You can't remove yourself as a driver")
  await prisma.$transaction(async (tx) => {
    await tx.vehicle.updateMany({ where: { assignedDriverId: driver.id }, data: { assignedDriverId: null } })
    await tx.driver.update({ where: { id: driver.id }, data: { companyId: null, status: "OFF_DUTY" } })
    await notify({ userId: driver.userId, type: "driver.unlinked", title: "Removed from company", body: `${company.tradingName ?? company.legalName} removed you from their drivers.` }, tx)
    await audit({ actorId: userId, action: "driver.unlink", entityType: "Driver", entityId: driver.id, metadata: { companyId: company.id }, ipAddress: ip }, tx)
  })
}

export async function getOwnDriverProfile(userId: string) {
  const driver = await prisma.driver.findUnique({
    where: { userId },
    select: { ...driverSelect, company: { select: { id: true, legalName: true, tradingName: true, phone: true, type: true } } },
  })
  if (!driver) throw notFound("Driver profile")
  return driver
}

export async function setOwnStatus(userId: string, status: "AVAILABLE" | "OFF_DUTY") {
  const driver = await prisma.driver.findUnique({ where: { userId }, select: { id: true, status: true, verificationStatus: true, companyId: true } })
  if (!driver) throw notFound("Driver profile")
  if (driver.status === "ON_TRIP") throw conflict("You're on a trip. Complete it before changing your availability.")
  if (status === "AVAILABLE" && driver.verificationStatus !== "VERIFIED") throw conflict("Your driver profile must be verified before you can go available")
  if (status === "AVAILABLE" && !driver.companyId) throw conflict("Join a transport company or truck owner before going available")
  return prisma.driver.update({ where: { id: driver.id }, data: { status }, select: driverSelect })
}

export async function updateOwnLicence(
  userId: string,
  input: { licenceNumber?: string; licenceCategories?: string[]; licenceExpiresAt?: Date },
  ip: string | null,
) {
  const driver = await prisma.driver.findUnique({ where: { userId }, select: { id: true } })
  if (!driver) throw notFound("Driver profile")
  const updated = await prisma.driver.update({
    where: { id: driver.id },
    data: { ...input, verificationStatus: "PENDING", verificationNote: null, status: "OFF_DUTY" },
    select: driverSelect,
  })
  await audit({ actorId: userId, action: "driver.update_licence", entityType: "Driver", entityId: driver.id, ipAddress: ip })
  return updated
}
