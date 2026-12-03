import { Router, type Response } from "express"
import { isProduction } from "../../config/env.ts"
import { authenticate } from "../../middleware/authenticate.ts"
import { authLimiter, refreshLimiter } from "../../middleware/rate-limit.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import { loginSchema, registerSchema } from "./auth.schemas.ts"
import * as auth from "./auth.service.ts"
import { getSessionUser } from "./session.service.ts"
import { REFRESH_COOKIE, refreshCookieOptions } from "./tokens.ts"

export const authRouter = Router()

function sendSession(res: Response, session: Awaited<ReturnType<typeof auth.login>>, status = 200) {
  res.cookie(REFRESH_COOKIE, session.refreshToken, refreshCookieOptions(isProduction))
  res.status(status).json({ accessToken: session.accessToken, expiresIn: session.expiresIn, user: session.user })
}

authRouter.post("/register", authLimiter, async (req, res) => {
  const input = registerSchema.parse(req.body)
  sendSession(res, await auth.register(input, clientMeta(req)), 201)
})

authRouter.post("/login", authLimiter, async (req, res) => {
  const { email, password } = loginSchema.parse(req.body)
  sendSession(res, await auth.login(email, password, clientMeta(req)))
})

authRouter.post("/refresh", refreshLimiter, async (req, res) => {
  try {
    sendSession(res, await auth.refresh(req.cookies?.[REFRESH_COOKIE], clientMeta(req)))
  } catch (err) {
    res.clearCookie(REFRESH_COOKIE, { path: "/api/v1/auth" })
    throw err
  }
})

authRouter.post("/logout", async (req, res) => {
  await auth.logout(req.cookies?.[REFRESH_COOKIE])
  res.clearCookie(REFRESH_COOKIE, { path: "/api/v1/auth" })
  res.status(204).end()
})

authRouter.get("/me", authenticate, async (req, res) => {
  res.json({ user: await getSessionUser(requireAuthContext(req).userId) })
})
