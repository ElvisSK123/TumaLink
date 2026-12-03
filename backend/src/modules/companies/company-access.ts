import type { CompanyType } from "../../generated/prisma/client.ts"
import { forbidden, notFound } from "../../lib/errors.ts"
import { prisma } from "../../lib/prisma.ts"

/**
 * Resolves the company the user is acting for and checks they may manage it.
 * When `companyId` is omitted, the user's first company of an allowed type is used.
 */
export async function requireManagedCompany(userId: string, types: CompanyType[], companyId?: string) {
  const membership = await prisma.companyMember.findFirst({
    where: {
      userId,
      role: { in: ["OWNER", "MANAGER"] },
      company: { type: { in: types }, ...(companyId ? { id: companyId } : {}) },
    },
    orderBy: { createdAt: "asc" },
    select: { role: true, company: true },
  })
  if (!membership) {
    if (companyId) throw forbidden("You don't manage this company")
    throw notFound("Company")
  }
  return membership.company
}

export const TRANSPORT_TYPES: CompanyType[] = ["TRANSPORT_COMPANY", "OWNER_OPERATOR"]
