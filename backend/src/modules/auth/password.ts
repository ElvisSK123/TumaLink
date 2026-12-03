import argon2 from "argon2"

const OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const

export const hashPassword = (plain: string) => argon2.hash(plain, OPTIONS)

let dummyHash: Promise<string> | null = null

/** Verifies a password. When the user doesn't exist, still spends the same time hashing to avoid account enumeration. */
export async function verifyPassword(hash: string | null, plain: string) {
  if (!hash) {
    dummyHash ??= argon2.hash("tumalink-timing-equaliser", OPTIONS)
    await argon2.verify(await dummyHash, plain).catch(() => false)
    return false
  }
  return argon2.verify(hash, plain).catch(() => false)
}
