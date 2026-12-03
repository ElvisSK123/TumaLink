import { Router } from "express"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import { prisma } from "../../lib/prisma.ts"
import { getSessionUser } from "../auth/session.service.ts"
import { audit } from "../audit/audit.service.ts"
import { emailProvider, smsProvider } from "../notifications/channels/index.ts"

export const usersRouter = Router()
usersRouter.use(authenticate)

usersRouter.patch("/me", async (req, res) => {
  const { userId } = requireAuthContext(req)
  const input = z
    .object({
      fullName: z.string().trim().min(2).max(120),
      phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/),
      locale: z.enum(["en", "fr", "rw", "sw"]),
    })
    .partial()
    .parse(req.body)
  await prisma.user.update({ where: { id: userId }, data: input })
  res.json({ user: await getSessionUser(userId) })
})

/** Email/SMS notification settings, whether each channel is set up on this server, and recent messages. */
async function notificationSettings(userId: string) {
  const [user, recent] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, phone: true, emailNotifications: true, smsNotifications: true } }),
    prisma.notificationDelivery.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, channel: true, recipient: true, subject: true, body: true, status: true, lastError: true, sentAt: true, createdAt: true },
    }),
  ])
  return {
    email: { enabled: user.emailNotifications, address: user.email, available: emailProvider() !== null },
    sms: { enabled: user.smsNotifications, phone: user.phone, available: smsProvider() !== null },
    recent,
  }
}

usersRouter.get("/me/notification-settings", async (req, res) => {
  const { userId } = requireAuthContext(req)
  res.json(await notificationSettings(userId))
})

usersRouter.patch("/me/notification-settings", async (req, res) => {
  const { userId } = requireAuthContext(req)
  const input = z.object({ email: z.boolean(), sms: z.boolean() }).partial().strict().parse(req.body)
  await prisma.user.update({ where: { id: userId }, data: { emailNotifications: input.email, smsNotifications: input.sms } })
  await audit({ actorId: userId, action: "user.notification_settings", entityType: "User", entityId: userId, metadata: input, ipAddress: clientMeta(req).ipAddress })
  res.json(await notificationSettings(userId))
})
