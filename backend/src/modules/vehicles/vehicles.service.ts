import type { z } from "zod"
import { badRequest, conflict, notFound } from "../../lib/errors.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { TRANSPORT_TYPES, requireManagedCompany } from "../companies/company-access.ts"
import { VERIFIED_FIELDS, type vehicleInput, type vehicleUpdate } from "./vehicles.schemas.ts"

export const vehicleSelect = {
  id: true,
  registrationNumber: true,
  registrationCountry: true,
  make: true,
  model: true,
  manufactureYear: true,
  capacityKg: true,
  volumeM3: true,
  availability: true,
  verificationStatus: true,
  verificationNote: true,
  insuranceProvider: true,
  insurancePolicyNumber: true,
  insuranceExpiresAt: true,
  transportAuthorization: true,
  authorizationExpiresAt: true,
  createdAt: true,
  category: { select: { id: true, key: true, name: true } },
  assignedDriver: { select: { id: true, user: { select: { fullName: true, phone: true } } } },
} as const

async function loadOwnedVehicle(userId: string, vehicleId: string) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const vehicle = await prisma.vehicle.findFirst({ where: { id: vehicleId, companyId: company.id } })
  if (!vehicle) throw notFound("Vehicle")
  return { company, vehicle }
}

export async function listVehicles(userId: string) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const items = await prisma.vehicle.findMany({ where: { companyId: company.id }, select: vehicleSelect, orderBy: { createdAt: "desc" } })
  return { companyId: company.id, items }
}

async function checkCategoryCapacity(categoryId: string, capacityKg: number) {
  const category = await prisma.vehicleCategory.findUnique({ where: { id: categoryId } })
  if (!category) throw badRequest("Unknown vehicle category")
  if (capacityKg < category.minCapacityKg || capacityKg > category.maxCapacityKg) {
    throw badRequest(`${category.name} capacity must be between ${category.minCapacityKg.toLocaleString()} and ${category.maxCapacityKg.toLocaleString()} kg`)
  }
}

export async function createVehicle(userId: string, input: z.infer<typeof vehicleInput>, ip: string | null) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  await checkCategoryCapacity(input.categoryId, input.capacityKg)
  const vehicle = await prisma.vehicle.create({
    data: { ...input, companyId: company.id, registrationCountry: company.countryCode, verificationStatus: "PENDING" },
    select: vehicleSelect,
  })
  await audit({ actorId: userId, action: "vehicle.create", entityType: "Vehicle", entityId: vehicle.id, ipAddress: ip })
  return vehicle
}

export async function updateVehicle(userId: string, vehicleId: string, input: z.infer<typeof vehicleUpdate>, ip: string | null) {
  const { vehicle } = await loadOwnedVehicle(userId, vehicleId)
  if (input.categoryId || input.capacityKg) {
    await checkCategoryCapacity(input.categoryId ?? vehicle.categoryId, input.capacityKg ?? vehicle.capacityKg)
  }
  const needsReverification = VERIFIED_FIELDS.some((f) => input[f] !== undefined && input[f] !== vehicle[f])
  const updated = await prisma.vehicle.update({
    where: { id: vehicle.id },
    data: { ...input, ...(needsReverification ? { verificationStatus: "PENDING", verificationNote: null } : {}) },
    select: vehicleSelect,
  })
  await audit({ actorId: userId, action: "vehicle.update", entityType: "Vehicle", entityId: vehicle.id, metadata: { needsReverification }, ipAddress: ip })
  return updated
}

export async function setAvailability(userId: string, vehicleId: string, availability: "AVAILABLE" | "MAINTENANCE" | "INACTIVE") {
  const { vehicle } = await loadOwnedVehicle(userId, vehicleId)
  if (vehicle.availability === "ON_TRIP") throw conflict("This vehicle is on a trip. Finish the trip first.")
  return prisma.vehicle.update({ where: { id: vehicle.id }, data: { availability }, select: vehicleSelect })
}

export async function assignDriver(userId: string, vehicleId: string, driverId: string | null, ip: string | null) {
  const { company, vehicle } = await loadOwnedVehicle(userId, vehicleId)
  if (vehicle.availability === "ON_TRIP") throw conflict("Can't change the driver while the vehicle is on a trip")
  if (driverId) {
    const driver = await prisma.driver.findFirst({ where: { id: driverId, companyId: company.id } })
    if (!driver) throw notFound("Driver")
  }
  const updated = await prisma.$transaction(async (tx) => {
    // A driver can only be assigned to one vehicle at a time.
    if (driverId) await tx.vehicle.updateMany({ where: { assignedDriverId: driverId, NOT: { id: vehicle.id } }, data: { assignedDriverId: null } })
    return tx.vehicle.update({ where: { id: vehicle.id }, data: { assignedDriverId: driverId }, select: vehicleSelect })
  })
  await audit({ actorId: userId, action: "vehicle.assign_driver", entityType: "Vehicle", entityId: vehicle.id, metadata: { driverId }, ipAddress: ip })
  return updated
}
