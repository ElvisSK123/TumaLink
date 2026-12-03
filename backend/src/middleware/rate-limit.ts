import { rateLimit } from "express-rate-limit"

const handler = (_req: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }) =>
  res.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many requests. Please wait a moment and try again." } })

const common = { standardHeaders: "draft-8", legacyHeaders: false, handler } as const

/** General API limit. Uses the in-memory store; switch to a Redis store when running more than one instance. */
export const apiLimiter = rateLimit({ windowMs: 60_000, limit: 300, ...common })

/**
 * Sign-in and registration: only failed attempts count, so password guessing is slowed
 * without locking out people who sign in successfully.
 */
export const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, skipSuccessfulRequests: true, ...common })

/** Session renewal runs on every page load, so it gets its own, more generous limit. */
export const refreshLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 300, ...common })
