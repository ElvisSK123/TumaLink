import type { NextFunction, Request, Response } from "express"
import { AppError } from "../lib/errors.ts"
import { verifyAccessToken } from "../modules/auth/tokens.ts"

/** Requires a valid `Authorization: Bearer <access token>` header. */
export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.get("authorization")
  if (!header?.startsWith("Bearer ")) return next(new AppError("UNAUTHENTICATED", "Sign in required"))
  try {
    req.auth = verifyAccessToken(header.slice(7))
    next()
  } catch {
    next(new AppError("UNAUTHENTICATED", "Your session has expired. Please sign in again."))
  }
}
