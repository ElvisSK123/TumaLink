import { createHash, randomBytes } from "node:crypto"
import jwt from "jsonwebtoken"
import { z } from "zod"
import { env } from "../../config/env.ts"

const ISSUER = "tumalink-api"
const AUDIENCE = "tumalink-web"

const accessClaims = z.object({
  sub: z.string().uuid(),
  roles: z.array(z.string()),
  sid: z.string().uuid(),
})

export function signAccessToken(input: { userId: string; roles: string[]; sessionId: string }) {
  return jwt.sign({ roles: input.roles, sid: input.sessionId }, env.JWT_ACCESS_SECRET, {
    algorithm: "HS256",
    subject: input.userId,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
  })
}

export function verifyAccessToken(token: string) {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"], issuer: ISSUER, audience: AUDIENCE })
  const claims = accessClaims.parse(payload)
  return { userId: claims.sub, roles: claims.roles, sessionId: claims.sid }
}

/** Opaque refresh token: 256 random bits. Only its SHA-256 hash is stored. */
export function createRefreshToken() {
  const token = randomBytes(32).toString("base64url")
  return { token, tokenHash: hashRefreshToken(token) }
}

export const hashRefreshToken = (token: string) => createHash("sha256").update(token).digest("hex")

export const REFRESH_COOKIE = "tl_rt"
export const refreshCookieOptions = (secure: boolean) =>
  ({
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/api/v1/auth",
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  }) as const
