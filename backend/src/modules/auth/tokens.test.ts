import { randomUUID } from "node:crypto"
import jwt from "jsonwebtoken"
import { describe, expect, it } from "vitest"
import { createRefreshToken, hashRefreshToken, signAccessToken, verifyAccessToken } from "./tokens.ts"

describe("access tokens", () => {
  it("round-trips user id, roles and session", () => {
    const input = { userId: randomUUID(), roles: ["CUSTOMER"], sessionId: randomUUID() }
    expect(verifyAccessToken(signAccessToken(input))).toEqual(input)
  })

  it("rejects tokens signed with another secret", () => {
    const forged = jwt.sign({ roles: ["PLATFORM_ADMIN"], sid: randomUUID() }, "another-secret-another-secret-123456", {
      subject: randomUUID(),
      issuer: "tumalink-api",
      audience: "tumalink-web",
    })
    expect(() => verifyAccessToken(forged)).toThrow()
  })

  it("rejects the 'none' algorithm", () => {
    const unsigned = jwt.sign({ roles: ["PLATFORM_ADMIN"], sid: randomUUID() }, "", { algorithm: "none", subject: randomUUID() })
    expect(() => verifyAccessToken(unsigned)).toThrow()
  })
})

describe("refresh tokens", () => {
  it("are random and stored only as a hash", () => {
    const a = createRefreshToken()
    const b = createRefreshToken()
    expect(a.token).not.toBe(b.token)
    expect(a.tokenHash).toBe(hashRefreshToken(a.token))
    expect(a.tokenHash).not.toContain(a.token)
    expect(a.token.length).toBeGreaterThanOrEqual(43)
  })
})
