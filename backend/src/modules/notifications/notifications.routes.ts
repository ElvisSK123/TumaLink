import { Router } from "express"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requireAuthContext } from "../../lib/request.ts"
import { prisma } from "../../lib/prisma.ts"

export const notificationsRouter = Router()
notificationsRouter.use(authenticate)

notificationsRouter.get("/", async (req, res) => {
  const { userId } = requireAuthContext(req)
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ])
  res.json({ items, unread })
})

notificationsRouter.post("/read", async (req, res) => {
  const { userId } = requireAuthContext(req)
  const { ids } = z.object({ ids: z.array(z.string().uuid()).max(100).optional() }).parse(req.body ?? {})
  const result = await prisma.notification.updateMany({
    where: { userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
    data: { readAt: new Date() },
  })
  res.json({ updated: result.count })
})
