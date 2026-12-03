import { Router } from "express"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requireAuthContext } from "../../lib/request.ts"
import { prisma } from "../../lib/prisma.ts"
import { getSessionUser } from "../auth/session.service.ts"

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
