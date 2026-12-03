import { Router } from "express"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requirePermission } from "../../middleware/authorize.ts"
import { conflict, notFound } from "../../lib/errors.ts"
import { pageResult, paginate, paginationQuery } from "../../lib/pagination.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { ROLE_KEYS } from "../rbac/rbac.constants.ts"
import { ANALYTICS_RANGES, platformAnalytics, type AnalyticsRange } from "./analytics.service.ts"
import { decide, verificationQueue } from "./verification.service.ts"
import { listBookingsQuery } from "../bookings/bookings.schemas.ts"
import { listBookings } from "../bookings/bookings.service.ts"

export const adminRouter = Router()
adminRouter.use(authenticate)

adminRouter.get("/analytics", requirePermission("admin:analytics"), async (req, res) => {
  const { range } = z.object({ range: z.enum(Object.keys(ANALYTICS_RANGES) as [AnalyticsRange, ...AnalyticsRange[]]).default("30d") }).parse(req.query)
  res.json(await platformAnalytics(range))
})

adminRouter.get("/verifications", requirePermission("admin:verify"), async (_req, res) => {
  res.json(await verificationQueue())
})

adminRouter.post("/verifications/:kind/:id", requirePermission("admin:verify"), async (req, res) => {
  const { kind, id } = z.object({ kind: z.enum(["company", "vehicle", "driver"]), id: z.string().uuid() }).parse(req.params)
  const body = z
    .object({ decision: z.enum(["VERIFIED", "REJECTED"]), note: z.string().trim().max(500).nullable().optional() })
    .refine((b) => b.decision === "VERIFIED" || (b.note && b.note.length >= 5), { message: "Give the reason for a rejection (at least 5 characters)", path: ["note"] })
    .parse(req.body)
  const { userId } = requireAuthContext(req)
  res.json(await decide(kind, id, body.decision, body.note ?? null, userId, clientMeta(req).ipAddress))
})

adminRouter.get("/users", requirePermission("admin:users"), async (req, res) => {
  const q = paginationQuery
    .extend({
      search: z.string().trim().max(100).optional(),
      role: z.enum(ROLE_KEYS as [string, ...string[]]).optional(),
      status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]).optional(),
    })
    .parse(req.query)
  const where = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.role ? { roles: { some: { role: { key: q.role } } } } : {}),
    ...(q.search
      ? { OR: [{ fullName: { contains: q.search, mode: "insensitive" as const } }, { email: { contains: q.search, mode: "insensitive" as const } }, { phone: { contains: q.search } }] }
      : {}),
  }
  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      ...paginate(q),
      select: {
        id: true, fullName: true, email: true, phone: true, status: true, createdAt: true, lastLoginAt: true,
        roles: { select: { role: { select: { key: true } } } },
        memberships: { select: { company: { select: { legalName: true, verificationStatus: true } } } },
      },
    }),
    prisma.user.count({ where }),
  ])
  res.json(pageResult(items.map((u) => ({ ...u, roles: u.roles.map((r) => r.role.key), companies: u.memberships.map((m) => m.company), memberships: undefined })), total, q))
})

adminRouter.patch("/users/:id/status", requirePermission("admin:users"), async (req, res) => {
  const { userId: adminId } = requireAuthContext(req)
  const id = z.string().uuid().parse(req.params.id)
  const { status } = z.object({ status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]) }).parse(req.body)
  if (id === adminId) throw conflict("You can't change your own account status")
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } })
  if (!user) throw notFound("User")
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { status } })
    // Suspended or deactivated accounts are signed out everywhere.
    if (status !== "ACTIVE") await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })
    await audit({ actorId: adminId, action: "user.status", entityType: "User", entityId: id, metadata: { status }, ipAddress: clientMeta(req).ipAddress }, tx)
  })
  res.json({ id, status })
})

adminRouter.get("/audit-logs", requirePermission("admin:audit"), async (req, res) => {
  const q = paginationQuery.extend({ action: z.string().trim().max(60).optional() }).parse(req.query)
  const where = q.action ? { action: { startsWith: q.action } } : {}
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, ...paginate(q), include: { actor: { select: { fullName: true, email: true } } } }),
    prisma.auditLog.count({ where }),
  ])
  res.json(pageResult(items, total, q))
})

adminRouter.get("/bookings", requirePermission("admin:bookings"), async (req, res) => {
  res.json(await listBookings({}, listBookingsQuery.parse(req.query)))
})
