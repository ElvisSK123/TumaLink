import type { Request } from "express"
import { AppError } from "./errors.ts"

export function requireAuthContext(req: Request) {
  if (!req.auth) throw new AppError("UNAUTHENTICATED", "Sign in required")
  return req.auth
}

export function clientMeta(req: Request) {
  return { ipAddress: req.ip ?? null, userAgent: req.get("user-agent")?.slice(0, 300) ?? null }
}
