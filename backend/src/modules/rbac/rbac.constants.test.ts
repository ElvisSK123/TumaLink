import { describe, expect, it } from "vitest"
import { PERMISSIONS, ROLES } from "./rbac.constants.ts"

describe("role definitions", () => {
  it("only reference permissions that exist", () => {
    for (const role of Object.values(ROLES)) for (const p of role.permissions) expect(PERMISSIONS).toHaveProperty(p)
  })

  it("keep admin permissions away from non-admin roles", () => {
    for (const [key, role] of Object.entries(ROLES)) {
      if (key === "PLATFORM_ADMIN") continue
      expect(role.permissions.some((p) => p.startsWith("admin:"))).toBe(false)
    }
  })

  it("give the platform admin every permission", () => {
    expect([...ROLES.PLATFORM_ADMIN.permissions].sort()).toEqual(Object.keys(PERMISSIONS).sort())
  })
})
