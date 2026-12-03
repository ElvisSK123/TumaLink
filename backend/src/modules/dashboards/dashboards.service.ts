import type { BookingStatus } from "../../generated/prisma/client.ts"
import { prisma } from "../../lib/prisma.ts"
import { notFound } from "../../lib/errors.ts"
import { sumDecimals } from "../../lib/money.ts"
import { TRANSPORT_TYPES, requireManagedCompany } from "../companies/company-access.ts"

const ACTIVE_BOOKING: BookingStatus[] = ["CONFIRMED", "DRIVER_ASSIGNED", "IN_TRANSIT"]
const OPEN_BOOKING: BookingStatus[] = ["PENDING", "AWAITING_QUOTES", "QUOTED"]
const DONE_BOOKING: BookingStatus[] = ["DELIVERED", "COMPLETED"]

const startOfMonth = () => {
  const d = new Date()
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
}

const bookingListSelect = {
  id: true,
  reference: true,
  division: true,
  status: true,
  createdAt: true,
  scheduledFor: true,
  agreedPrice: true,
  currencyCode: true,
  cargoDescription: true,
  pickupLocation: { select: { city: true, addressLine: true, countryCode: true } },
  dropoffLocation: { select: { city: true, addressLine: true, countryCode: true } },
} as const

function countsByStatus(rows: { status: string; _count: { _all: number } }[]) {
  return Object.fromEntries(rows.map((r) => [r.status, r._count._all])) as Record<string, number>
}

// ─────────────── Customer ───────────────
export async function customerDashboard(userId: string) {
  const [statusRows, recent, payments] = await Promise.all([
    prisma.booking.groupBy({ by: ["status"], where: { customerId: userId }, _count: { _all: true } }),
    prisma.booking.findMany({ where: { customerId: userId }, select: bookingListSelect, orderBy: { createdAt: "desc" }, take: 8 }),
    prisma.payment.findMany({ where: { payerId: userId, status: "SUCCEEDED" }, select: { amount: true, currencyCode: true } }),
  ])
  const byStatus = countsByStatus(statusRows)
  const sum = (list: BookingStatus[]) => list.reduce((s, k) => s + (byStatus[k] ?? 0), 0)
  return {
    counts: {
      total: Object.values(byStatus).reduce((a, b) => a + b, 0),
      open: sum(OPEN_BOOKING),
      active: sum(ACTIVE_BOOKING),
      completed: sum(DONE_BOOKING),
      cancelled: byStatus.CANCELLED ?? 0,
    },
    totalPaid: { amount: sumDecimals(payments.filter((p) => p.currencyCode === "RWF").map((p) => p.amount)).toFixed(0), currencyCode: "RWF" },
    recentBookings: recent,
  }
}

// ─────────────── Transport company & truck owner ───────────────
export async function transportDashboard(userId: string) {
  const company = await requireManagedCompany(userId, TRANSPORT_TYPES)
  const in30Days = new Date(Date.now() + 30 * 86_400_000)

  const [vehicleRows, driverRows, verifiedCategories, quoteRows, activeTrips, earningsMonth, earningsAll, expiring, completedTrips] = await Promise.all([
    prisma.vehicle.groupBy({ by: ["availability", "verificationStatus"], where: { companyId: company.id }, _count: { _all: true } }),
    prisma.driver.groupBy({ by: ["status", "verificationStatus"], where: { companyId: company.id }, _count: { _all: true } }),
    prisma.vehicle.findMany({ where: { companyId: company.id, verificationStatus: "VERIFIED", availability: { not: "INACTIVE" } }, select: { categoryId: true }, distinct: ["categoryId"] }),
    prisma.quotation.groupBy({ by: ["status"], where: { companyId: company.id }, _count: { _all: true } }),
    prisma.trip.findMany({
      where: { companyId: company.id, status: { notIn: ["DELIVERED", "CANCELLED"] } },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        status: true,
        createdAt: true,
        vehicle: { select: { registrationNumber: true } },
        driver: { select: { user: { select: { fullName: true } } } },
        booking: { select: bookingListSelect },
      },
    }),
    prisma.ledgerEntry.aggregate({ where: { companyId: company.id, type: "TRANSPORTER_EARNING", currencyCode: "RWF", createdAt: { gte: startOfMonth() } }, _sum: { amount: true } }),
    prisma.ledgerEntry.aggregate({ where: { companyId: company.id, type: "TRANSPORTER_EARNING", currencyCode: "RWF" }, _sum: { amount: true } }),
    prisma.vehicle.findMany({
      where: {
        companyId: company.id,
        OR: [{ insuranceExpiresAt: { lte: in30Days } }, { authorizationExpiresAt: { lte: in30Days } }],
      },
      select: { id: true, registrationNumber: true, insuranceExpiresAt: true, authorizationExpiresAt: true },
    }),
    prisma.trip.count({ where: { companyId: company.id, status: "DELIVERED" } }),
  ])

  const categoryIds = verifiedCategories.map((v) => v.categoryId)
  const openRequests = categoryIds.length
    ? await prisma.booking.count({ where: { status: { in: ["AWAITING_QUOTES", "QUOTED"] }, OR: [{ vehicleCategoryId: { in: categoryIds } }, { vehicleCategoryId: null }], quotations: { none: { companyId: company.id } } } })
    : 0

  const sumWhere = <T extends { _count: { _all: number } }>(rows: T[], pred: (r: T) => boolean) => rows.filter(pred).reduce((s, r) => s + r._count._all, 0)

  return {
    company: { id: company.id, type: company.type, legalName: company.legalName, tradingName: company.tradingName, verificationStatus: company.verificationStatus, verificationNote: company.verificationNote },
    fleet: {
      total: sumWhere(vehicleRows, () => true),
      verified: sumWhere(vehicleRows, (r) => r.verificationStatus === "VERIFIED"),
      pendingVerification: sumWhere(vehicleRows, (r) => r.verificationStatus === "PENDING"),
      available: sumWhere(vehicleRows, (r) => r.availability === "AVAILABLE" && r.verificationStatus === "VERIFIED"),
      onTrip: sumWhere(vehicleRows, (r) => r.availability === "ON_TRIP"),
      maintenance: sumWhere(vehicleRows, (r) => r.availability === "MAINTENANCE"),
    },
    drivers: {
      total: sumWhere(driverRows, () => true),
      verified: sumWhere(driverRows, (r) => r.verificationStatus === "VERIFIED"),
      available: sumWhere(driverRows, (r) => r.status === "AVAILABLE"),
      onTrip: sumWhere(driverRows, (r) => r.status === "ON_TRIP"),
    },
    quotations: countsByStatus(quoteRows),
    openRequests,
    earnings: {
      currencyCode: "RWF",
      thisMonth: (earningsMonth._sum.amount ?? 0).toString(),
      allTime: (earningsAll._sum.amount ?? 0).toString(),
    },
    completedTrips,
    activeTrips,
    expiringDocuments: expiring,
  }
}

// ─────────────── Driver ───────────────
export async function driverDashboard(userId: string) {
  const driver = await prisma.driver.findUnique({
    where: { userId },
    select: {
      id: true,
      status: true,
      verificationStatus: true,
      verificationNote: true,
      licenceNumber: true,
      licenceCategories: true,
      licenceExpiresAt: true,
      company: { select: { id: true, legalName: true, tradingName: true, phone: true } },
      assignedVehicle: { select: { id: true, registrationNumber: true, make: true, model: true, capacityKg: true, category: { select: { name: true } } } },
    },
  })
  if (!driver) throw notFound("Driver profile")
  const [currentTrip, recentTrips, deliveredTotal, deliveredMonth] = await Promise.all([
    prisma.trip.findFirst({
      where: { driverId: driver.id, status: { notIn: ["DELIVERED", "CANCELLED"] } },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, createdAt: true, vehicle: { select: { registrationNumber: true } }, booking: { select: bookingListSelect } },
    }),
    prisma.trip.findMany({
      where: { driverId: driver.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, status: true, deliveredAt: true, createdAt: true, booking: { select: bookingListSelect } },
    }),
    prisma.trip.count({ where: { driverId: driver.id, status: "DELIVERED" } }),
    prisma.trip.count({ where: { driverId: driver.id, status: "DELIVERED", deliveredAt: { gte: startOfMonth() } } }),
  ])
  return { driver, currentTrip, recentTrips, deliveries: { total: deliveredTotal, thisMonth: deliveredMonth } }
}

// ─────────────── Material supplier ───────────────
export async function supplierDashboard(userId: string) {
  const company = await requireManagedCompany(userId, ["MATERIAL_SUPPLIER"])
  const [catalog, orderRows, recentOrders, revenueMonth, revenueAll] = await Promise.all([
    prisma.supplierMaterial.groupBy({ by: ["isAvailable"], where: { companyId: company.id }, _count: { _all: true } }),
    prisma.booking.groupBy({ by: ["status"], where: { supplierCompanyId: company.id }, _count: { _all: true } }),
    prisma.booking.findMany({
      where: { supplierCompanyId: company.id },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { ...bookingListSelect, materialQuantity: true, materialUnit: true, material: { select: { name: true } } },
    }),
    prisma.ledgerEntry.aggregate({ where: { companyId: company.id, type: "SUPPLIER_EARNING", currencyCode: "RWF", createdAt: { gte: startOfMonth() } }, _sum: { amount: true } }),
    prisma.ledgerEntry.aggregate({ where: { companyId: company.id, type: "SUPPLIER_EARNING", currencyCode: "RWF" }, _sum: { amount: true } }),
  ])
  const byStatus = countsByStatus(orderRows)
  const sum = (list: BookingStatus[]) => list.reduce((s, k) => s + (byStatus[k] ?? 0), 0)
  return {
    company: { id: company.id, legalName: company.legalName, tradingName: company.tradingName, verificationStatus: company.verificationStatus, verificationNote: company.verificationNote },
    catalog: {
      total: catalog.reduce((s, r) => s + r._count._all, 0),
      available: catalog.filter((r) => r.isAvailable).reduce((s, r) => s + r._count._all, 0),
    },
    orders: { open: sum(OPEN_BOOKING), active: sum(ACTIVE_BOOKING), delivered: sum(DONE_BOOKING), cancelled: byStatus.CANCELLED ?? 0 },
    revenue: { currencyCode: "RWF", thisMonth: (revenueMonth._sum.amount ?? 0).toString(), allTime: (revenueAll._sum.amount ?? 0).toString() },
    recentOrders,
  }
}
