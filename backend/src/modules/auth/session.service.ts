import { prisma } from "../../lib/prisma.ts"
import { notFound } from "../../lib/errors.ts"
import { permissionsForRoles, rolesForUser } from "../rbac/rbac.service.ts"

/** Everything the web app needs to know about the signed-in user. */
export async function getSessionUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      locale: true,
      countryCode: true,
      status: true,
      createdAt: true,
      memberships: {
        select: {
          role: true,
          company: { select: { id: true, type: true, legalName: true, tradingName: true, verificationStatus: true } },
        },
      },
      driverProfile: { select: { id: true, verificationStatus: true, status: true, companyId: true } },
    },
  })
  if (!user) throw notFound("User")
  const roles = await rolesForUser(userId)
  const permissions = [...(await permissionsForRoles(roles))].sort()
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    locale: user.locale,
    countryCode: user.countryCode,
    status: user.status,
    createdAt: user.createdAt,
    roles,
    permissions,
    companies: user.memberships.map((m) => ({ ...m.company, memberRole: m.role })),
    driver: user.driverProfile,
  }
}

export type SessionUser = Awaited<ReturnType<typeof getSessionUser>>
