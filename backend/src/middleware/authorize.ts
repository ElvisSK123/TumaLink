import type { NextFunction, Request, Response } from "express"
import { AppError, forbidden } from "../lib/errors.ts"
import type { PermissionKey } from "../modules/rbac/rbac.constants.ts"
import { permissionsForRoles } from "../modules/rbac/rbac.service.ts"

/** Allows the request when the user holds at least one of the listed permissions. */
export function requirePermission(...permissions: PermissionKey[]) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(new AppError("UNAUTHENTICATED", "Sign in required"))
    const granted = await permissionsForRoles(req.auth.roles)
    if (permissions.some((p) => granted.has(p))) return next()
    next(forbidden())
  }
}
