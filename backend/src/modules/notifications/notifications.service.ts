import type { Prisma } from "../../generated/prisma/client.ts"
import { prisma } from "../../lib/prisma.ts"

type Tx = Prisma.TransactionClient

/** In-app notification. Email/SMS/push channels plug in here once providers are configured. */
export function notify(input: { userId: string; type: string; title: string; body: string; data?: Prisma.InputJsonValue }, tx: Tx = prisma) {
  return tx.notification.create({ data: { ...input, channel: "IN_APP" } })
}

/** Notifies every owner/manager of a company. */
export async function notifyCompany(companyId: string, input: { type: string; title: string; body: string; data?: Prisma.InputJsonValue }, tx: Tx = prisma) {
  const members = await tx.companyMember.findMany({ where: { companyId, role: { in: ["OWNER", "MANAGER"] } }, select: { userId: true } })
  if (members.length) await tx.notification.createMany({ data: members.map((m) => ({ ...input, userId: m.userId, channel: "IN_APP" as const })) })
}
