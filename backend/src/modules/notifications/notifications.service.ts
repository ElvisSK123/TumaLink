import type { Prisma } from "../../generated/prisma/client.ts"
import { prisma } from "../../lib/prisma.ts"
import { emailProvider, smsProvider } from "./channels/index.ts"
import { channelsFor } from "./policy.ts"
import { renderSms } from "./render.ts"

type Tx = Prisma.TransactionClient
interface NotifyInput {
  type: string
  title: string
  body: string
  data?: Prisma.InputJsonValue
}

/**
 * Creates the in-app notification and, in the same transaction, queues the email/SMS copies
 * the user wants (outbox). The delivery worker sends them after the transaction commits,
 * so a rolled-back action never sends a message.
 */
export async function notify(input: NotifyInput & { userId: string }, tx: Tx = prisma) {
  const notification = await tx.notification.create({ data: { ...input, channel: "IN_APP" } })
  await queueDeliveries(tx, notification)
  return notification
}

/** Notifies every owner/manager of a company. */
export async function notifyCompany(companyId: string, input: NotifyInput, tx: Tx = prisma) {
  const members = await tx.companyMember.findMany({ where: { companyId, role: { in: ["OWNER", "MANAGER"] } }, select: { userId: true } })
  for (const m of members) await notify({ ...input, userId: m.userId }, tx)
}

async function queueDeliveries(tx: Tx, n: { id: string; userId: string; type: string; title: string; body: string }) {
  const wanted = channelsFor(n.type)
  if (!wanted.email && !wanted.sms) return
  const user = await tx.user.findUnique({ where: { id: n.userId }, select: { email: true, phone: true, status: true, emailNotifications: true, smsNotifications: true } })
  if (!user || user.status !== "ACTIVE") return

  const rows: Prisma.NotificationDeliveryCreateManyInput[] = []
  if (wanted.email && user.emailNotifications) {
    const ready = emailProvider() !== null
    rows.push({
      notificationId: n.id,
      userId: n.userId,
      channel: "EMAIL",
      recipient: user.email,
      subject: n.title,
      body: n.body,
      status: ready ? "QUEUED" : "SKIPPED",
      lastError: ready ? null : "Email isn't set up on this server",
    })
  }
  if (wanted.sms && user.smsNotifications && user.phone) {
    const ready = smsProvider() !== null
    rows.push({
      notificationId: n.id,
      userId: n.userId,
      channel: "SMS",
      recipient: user.phone,
      body: renderSms(n.title, n.body),
      status: ready ? "QUEUED" : "SKIPPED",
      lastError: ready ? null : "SMS isn't set up on this server",
    })
  }
  if (rows.length) await tx.notificationDelivery.createMany({ data: rows })
}
