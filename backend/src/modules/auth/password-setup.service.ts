import { createHash, randomBytes } from "node:crypto"
import type { Prisma } from "../../generated/prisma/client.ts"
import { env } from "../../config/env.ts"
import { AppError } from "../../lib/errors.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { startSession } from "./auth.service.ts"
import { hashPassword } from "./password.ts"

/**
 * One-time "choose your password" links for accounts created on someone's behalf (drivers added by
 * their company). The token travels in the URL fragment (#token=…), so it never reaches server logs;
 * only its SHA-256 hash is stored. Links last 7 days and work once.
 */
export const SETUP_LINK_DAYS = 7
const hash = (token: string) => createHash("sha256").update(token).digest("hex")
const invalid = () => new AppError("NOT_FOUND", "This link has expired or was already used. Ask whoever added you for a new one.")

export async function issuePasswordSetupLink(tx: Prisma.TransactionClient, userId: string, issuedById: string) {
  const token = randomBytes(32).toString("base64url")
  const expiresAt = new Date(Date.now() + SETUP_LINK_DAYS * 86_400_000)
  // Only the newest link works.
  await tx.passwordSetupToken.deleteMany({ where: { userId, usedAt: null } })
  await tx.passwordSetupToken.create({ data: { userId, tokenHash: hash(token), expiresAt, issuedById } })
  return { url: `${env.PUBLIC_WEB_URL.replace(/\/$/, "")}/set-password#token=${token}`, expiresAt }
}

async function findUsable(token: string) {
  const row = await prisma.passwordSetupToken.findUnique({
    where: { tokenHash: hash(token) },
    select: { id: true, expiresAt: true, usedAt: true, user: { select: { id: true, fullName: true, email: true, status: true, passwordSetupRequired: true } } },
  })
  if (!row || row.usedAt || row.expiresAt < new Date() || row.user.status !== "ACTIVE" || !row.user.passwordSetupRequired) throw invalid()
  return row
}

/** Who the link is for, so the page can greet them. */
export async function checkPasswordSetup(token: string) {
  const { user } = await findUsable(token)
  return { fullName: user.fullName, email: user.email }
}

export async function completePasswordSetup(token: string, password: string, meta: { ipAddress: string | null; userAgent: string | null }) {
  const row = await findUsable(token)
  const passwordHash = await hashPassword(password)
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.passwordSetupToken.updateMany({ where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } })
    if (claimed.count !== 1) throw invalid()
    await tx.user.update({ where: { id: row.user.id }, data: { passwordHash, passwordSetupRequired: false, lastLoginAt: new Date() } })
    await tx.passwordSetupToken.deleteMany({ where: { userId: row.user.id, usedAt: null } })
    await audit({ actorId: row.user.id, action: "auth.password_setup", entityType: "User", entityId: row.user.id, ipAddress: meta.ipAddress }, tx)
  })
  return startSession(row.user.id, meta)
}
