import { prisma } from "../../lib/prisma.ts"
import type { PermissionKey } from "./rbac.constants.ts"

const CACHE_MS = 60_000
let cache: { loadedAt: number; byRole: Map<string, Set<string>> } | null = null

/** Role → permission map read from the database (so admins can change it without a deploy). */
async function rolePermissionMap() {
  if (cache && Date.now() - cache.loadedAt < CACHE_MS) return cache.byRole
  const rows = await prisma.rolePermission.findMany({ select: { role: { select: { key: true } }, permission: { select: { key: true } } } })
  const byRole = new Map<string, Set<string>>()
  for (const r of rows) {
    if (!byRole.has(r.role.key)) byRole.set(r.role.key, new Set())
    byRole.get(r.role.key)!.add(r.permission.key)
  }
  cache = { loadedAt: Date.now(), byRole }
  return byRole
}

export async function permissionsForRoles(roles: string[]): Promise<Set<string>> {
  const map = await rolePermissionMap()
  const out = new Set<string>()
  for (const role of roles) for (const p of map.get(role) ?? []) out.add(p)
  return out
}

export async function hasPermission(roles: string[], permission: PermissionKey) {
  return (await permissionsForRoles(roles)).has(permission)
}

export function clearPermissionCache() {
  cache = null
}

/** Current role keys for a user (read fresh from the database). */
export async function rolesForUser(userId: string): Promise<string[]> {
  const rows = await prisma.userRole.findMany({ where: { userId }, select: { role: { select: { key: true } } } })
  return [...new Set(rows.map((r) => r.role.key))]
}
