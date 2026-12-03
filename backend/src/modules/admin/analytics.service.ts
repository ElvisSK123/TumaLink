import { Prisma } from "../../generated/prisma/client.ts"
import type { BookingStatus } from "../../generated/prisma/client.ts"
import { prisma } from "../../lib/prisma.ts"

export const ANALYTICS_RANGES = { "30d": 30, "90d": 90, "12m": 365 } as const
export type AnalyticsRange = keyof typeof ANALYTICS_RANGES

/** Headline figures are reported in the primary market currency. */
const CURRENCY = "RWF"
const DONE: BookingStatus[] = ["DELIVERED", "COMPLETED"]
const UNDECIDED: BookingStatus[] = ["PENDING", "AWAITING_QUOTES", "QUOTED"]
const DAY = 86_400_000

async function periodFigures(from: Date, to: Date) {
  const where = { createdAt: { gte: from, lt: to } }
  const [statusRows, value, revenue, activeOperators] = await Promise.all([
    prisma.booking.groupBy({ by: ["status"], where, _count: { _all: true } }),
    prisma.booking.aggregate({ where: { ...where, status: { in: DONE }, currencyCode: CURRENCY }, _sum: { agreedPrice: true } }),
    prisma.ledgerEntry.aggregate({ where: { ...where, type: "PLATFORM_COMMISSION", currencyCode: CURRENCY }, _sum: { amount: true } }),
    prisma.trip.findMany({ where, select: { companyId: true }, distinct: ["companyId"] }),
  ])
  const total = statusRows.reduce((s, r) => s + r._count._all, 0)
  const count = (keys: BookingStatus[]) => statusRows.filter((r) => keys.includes(r.status)).reduce((s, r) => s + r._count._all, 0)
  const decided = total - count(UNDECIDED)
  const cancelled = count(["CANCELLED"])
  return {
    bookings: total,
    completedBookings: count(DONE),
    cancelledBookings: cancelled,
    conversionRate: decided === 0 ? null : (decided - cancelled) / decided,
    cancellationRate: total === 0 ? null : cancelled / total,
    transportValue: (value._sum.agreedPrice ?? new Prisma.Decimal(0)).toString(),
    platformRevenue: (revenue._sum.amount ?? new Prisma.Decimal(0)).toString(),
    activeOperators: activeOperators.length,
  }
}

export async function platformAnalytics(range: AnalyticsRange) {
  const now = new Date()
  const days = ANALYTICS_RANGES[range]
  const from = new Date(now.getTime() - days * DAY)
  const prevFrom = new Date(from.getTime() - days * DAY)
  const twelveMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1))

  const [current, previous, usersTotal, usersNew, usersByRole, companiesByType, vehicles, drivers, monthlyRevenue, monthlyBookings, routes, materials, attention, recentSignups] =
    await Promise.all([
      periodFigures(from, now),
      periodFigures(prevFrom, from),
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: from } } }),
      prisma.$queryRaw<{ role: string; users: bigint }[]>`
        SELECT r."key" AS role, COUNT(DISTINCT ur."userId") AS users
        FROM "UserRole" ur JOIN "Role" r ON r."id" = ur."roleId"
        GROUP BY r."key" ORDER BY users DESC`,
      prisma.company.groupBy({ by: ["type", "verificationStatus"], _count: { _all: true } }),
      prisma.vehicle.groupBy({ by: ["verificationStatus"], _count: { _all: true } }),
      prisma.driver.groupBy({ by: ["verificationStatus"], _count: { _all: true } }),
      prisma.$queryRaw<{ month: Date; revenue: Prisma.Decimal | null }[]>`
        SELECT date_trunc('month', "createdAt") AS month, SUM("amount") AS revenue
        FROM "LedgerEntry"
        WHERE "type" = 'PLATFORM_COMMISSION'::"LedgerEntryType" AND "currencyCode" = ${CURRENCY} AND "createdAt" >= ${twelveMonthsAgo}
        GROUP BY 1 ORDER BY 1`,
      prisma.$queryRaw<{ month: Date; division: string; bookings: bigint }[]>`
        SELECT date_trunc('month', "createdAt") AS month, "division"::text AS division, COUNT(*) AS bookings
        FROM "Booking" WHERE "createdAt" >= ${twelveMonthsAgo}
        GROUP BY 1, 2 ORDER BY 1`,
      prisma.$queryRaw<{ origin: string; destination: string; division: string; cross_border: boolean; bookings: bigint; value: Prisma.Decimal | null }[]>`
        SELECT COALESCE(p."city", p."addressLine") AS origin, COALESCE(d."city", d."addressLine") AS destination,
               b."division"::text AS division, (p."countryCode" <> d."countryCode") AS cross_border,
               COUNT(*) AS bookings, SUM(b."agreedPrice") AS value
        FROM "Booking" b
        JOIN "Location" p ON p."id" = b."pickupLocationId"
        JOIN "Location" d ON d."id" = b."dropoffLocationId"
        WHERE b."createdAt" >= ${from} AND b."status" <> 'CANCELLED'::"BookingStatus"
        GROUP BY 1, 2, 3, 4 ORDER BY bookings DESC LIMIT 6`,
      prisma.$queryRaw<{ material: string; unit: string | null; orders: bigint; quantity: Prisma.Decimal | null; value: Prisma.Decimal | null }[]>`
        SELECT m."name" AS material, b."materialUnit"::text AS unit, COUNT(*) AS orders,
               SUM(b."materialQuantity") AS quantity, SUM(b."agreedPrice") AS value
        FROM "Booking" b JOIN "Material" m ON m."id" = b."materialId"
        WHERE b."createdAt" >= ${from} AND b."status" <> 'CANCELLED'::"BookingStatus"
        GROUP BY 1, 2 ORDER BY quantity DESC NULLS LAST LIMIT 6`,
      Promise.all([
        prisma.company.count({ where: { verificationStatus: "PENDING" } }),
        prisma.vehicle.count({ where: { verificationStatus: "PENDING" } }),
        prisma.driver.count({ where: { verificationStatus: "PENDING" } }),
        prisma.dispute.count({ where: { status: { in: ["OPEN", "IN_REVIEW"] } } }),
        prisma.booking.count({ where: { status: { in: ["PENDING", "AWAITING_QUOTES"] }, createdAt: { lt: new Date(now.getTime() - DAY) } } }),
      ]),
      prisma.user.findMany({
        orderBy: { createdAt: "desc" },
        take: 8,
        select: { id: true, fullName: true, email: true, createdAt: true, roles: { select: { role: { select: { key: true } } } } },
      }),
    ])

  // Fill all 12 months so charts have a continuous axis even when a month has no data.
  const months: { month: string; revenue: string; FREIGHT: number; MATERIALS: number; MOVING: number }[] = []
  for (let i = 11; i >= 0; i--) {
    const m = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))
    months.push({ month: m.toISOString().slice(0, 7), revenue: "0", FREIGHT: 0, MATERIALS: 0, MOVING: 0 })
  }
  const monthKey = (d: Date) => new Date(d).toISOString().slice(0, 7)
  for (const r of monthlyRevenue) {
    const row = months.find((m) => m.month === monthKey(r.month))
    if (row) row.revenue = (r.revenue ?? 0).toString()
  }
  for (const r of monthlyBookings) {
    const row = months.find((m) => m.month === monthKey(r.month))
    if (row && (r.division === "FREIGHT" || r.division === "MATERIALS" || r.division === "MOVING")) row[r.division] = Number(r.bookings)
  }

  const verificationCounts = <T extends { verificationStatus: string; _count: { _all: number } }>(rows: T[]) =>
    Object.fromEntries(rows.map((r) => [r.verificationStatus, r._count._all])) as Record<string, number>

  return {
    range,
    currencyCode: CURRENCY,
    generatedAt: now,
    periodStart: from,
    current,
    previous,
    users: {
      total: usersTotal,
      newInPeriod: usersNew,
      byRole: usersByRole.map((r) => ({ role: r.role, users: Number(r.users) })),
    },
    companies: companiesByType.map((c) => ({ type: c.type, verificationStatus: c.verificationStatus, count: c._count._all })),
    vehicles: verificationCounts(vehicles),
    drivers: verificationCounts(drivers),
    monthly: months,
    routes: routes.map((r) => ({ origin: r.origin, destination: r.destination, division: r.division, crossBorder: r.cross_border, bookings: Number(r.bookings), value: (r.value ?? 0).toString() })),
    materials: materials.map((m) => ({ material: m.material, unit: m.unit, orders: Number(m.orders), quantity: (m.quantity ?? 0).toString(), value: (m.value ?? 0).toString() })),
    attention: {
      pendingCompanies: attention[0],
      pendingVehicles: attention[1],
      pendingDrivers: attention[2],
      openDisputes: attention[3],
      staleRequests: attention[4],
    },
    recentSignups: recentSignups.map((u) => ({ id: u.id, fullName: u.fullName, email: u.email, createdAt: u.createdAt, roles: u.roles.map((r) => r.role.key) })),
  }
}
