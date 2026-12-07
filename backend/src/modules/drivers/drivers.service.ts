import { conflict, forbidden, notFound } from "../../lib/errors.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { TRANSPORT_TYPES, requireManagedCompany } from "../companies/company-access.ts"
import { notify } from "../notifications/notifications.service.ts"
import { randomBytes } from "node:crypto"
import { roleId } from "../auth/auth.service.ts"
import { hashPassword } from "../auth/password.ts"
import { issuePasswordSetupLink } from "../auth/password-setup.service.ts"

export const driverSelect = {
  id: true,
  licenceNumber: true,
  licenceCategories: true,
  licenceExpiresAt: true,
  status: true,
  verificationStatus: true,
  verificationNote: true,
  createdAt: true,
  user: { select: { id: true, fullName: true, email: true, phone: true, passwordSetupRequired: true } },
  assignedVehicle: { select: { id: true, registrationNumber: true, make: true, model: true } },
} as const

export async function listCompanyDrivers(userId: string) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const items = await prisma.driver.findMany({ where: { companyId: company.id }, select: driverSelect, orderBy: { createdAt: "desc" } })
  return { companyId: company.id, items }
}

/**
 * Adds a new driver to the manager's company. Drivers don't sign up themselves: this creates their
 * account with no usable password and returns a one-time link for the driver to choose one.
 * The driver still has to be verified by TumaLink before they can be assigned.
 */
export async function addDriver(
  managerId: string,
  input: { fullName: string; email: string; phone: string; licenceNumber: string; licenceCategories: string[]; licenceExpiresAt: Date; nationalIdNumber?: string },
  ip: string | null,
) {
  const company = await requireManagedCompany(managerId, TRANSPORT_TYPES)
  const existing = await prisma.user.findFirst({ where: { OR: [{ email: input.email }, { phone: input.phone }] }, select: { email: true, driverProfile: { select: { companyId: true } } } })
  if (existing) {
    if (existing.email === input.email && existing.driverProfile && !existing.driverProfile.companyId)
      throw conflict("This person already has a TumaLink driver account. Use \"They already have a driver account\" to add them.")
    throw conflict(existing.email === input.email ? "An account with this email already exists" : "An account with this phone number already exists")
  }
  // Random password nobody knows; the driver sets their own through the link.
  const placeholderHash = await hashPassword(randomBytes(32).toString("base64url"))

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { email: input.email, phone: input.phone, fullName: input.fullName, passwordHash: placeholderHash, passwordSetupRequired: true, countryCode: "RW" },
      select: { id: true },
    })
    await tx.userRole.create({ data: { userId: user.id, roleId: await roleId(tx, "DRIVER"), companyId: company.id } })
    const driver = await tx.driver.create({
      data: {
        userId: user.id,
        companyId: company.id,
        licenceNumber: input.licenceNumber,
        licenceCategories: input.licenceCategories,
        licenceExpiresAt: input.licenceExpiresAt,
        nationalIdNumber: input.nationalIdNumber ?? null,
        licenceCountry: "RW",
      },
      select: driverSelect,
    })
    const link = await issuePasswordSetupLink(tx, user.id, managerId)
    await audit({ actorId: managerId, action: "driver.add", entityType: "Driver", entityId: driver.id, metadata: { companyId: company.id }, ipAddress: ip }, tx)
    return { driver, setupLink: link }
  })
}

/** A fresh set-password link for a driver this company added who hasn't chosen a password yet. */
export async function reissueSetupLink(managerId: string, driverId: string, ip: string | null) {
  const company = await requireManagedCompany(managerId, TRANSPORT_TYPES)
  const driver = await prisma.driver.findFirst({ where: { id: driverId, companyId: company.id }, select: { id: true, userId: true, user: { select: { passwordSetupRequired: true } } } })
  if (!driver) throw notFound("Driver")
  // Never lets a company take over an account the driver already uses.
  if (!driver.user.passwordSetupRequired) throw forbidden("This driver has already set their password")
  return prisma.$transaction(async (tx) => {
    const link = await issuePasswordSetupLink(tx, driver.userId, managerId)
    await audit({ actorId: managerId, action: "driver.setup_link", entityType: "Driver", entityId: driver.id, ipAddress: ip }, tx)
    return link
  })
}

/** Links a driver who already has a TumaLink driver account to the manager's company. */
export async function linkDriver(userId: string, email: string, ip: string | null) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const driver = await prisma.driver.findFirst({ where: { user: { email } }, select: { id: true, companyId: true, userId: true } })
  if (!driver) throw notFound("No driver account uses this email. Add them as a new driver instead.")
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
