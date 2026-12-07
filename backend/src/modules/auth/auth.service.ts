import { randomUUID } from "node:crypto"
import type { Prisma } from "../../generated/prisma/client.ts"
import { env } from "../../config/env.ts"
import { AppError, conflict } from "../../lib/errors.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import type { RoleKey } from "../rbac/rbac.constants.ts"
import { rolesForUser } from "../rbac/rbac.service.ts"
import type { RegisterInput } from "./auth.schemas.ts"
import { hashPassword, verifyPassword } from "./password.ts"
import { getSessionUser } from "./session.service.ts"
import { createRefreshToken, hashRefreshToken, signAccessToken } from "./tokens.ts"

const DEFAULT_COUNTRY = "RW"

interface ClientMeta {
  ipAddress: string | null
  userAgent: string | null
}

const roleFor: Record<RegisterInput["accountType"], RoleKey> = {
  CUSTOMER: "CUSTOMER",
  TRANSPORT_COMPANY: "TRANSPORT_COMPANY_ADMIN",
  TRUCK_OWNER: "TRUCK_OWNER",
  SUPPLIER: "SUPPLIER_ADMIN",
}

export async function roleId(tx: Prisma.TransactionClient, key: RoleKey) {
  const role = await tx.role.findUnique({ where: { key }, select: { id: true } })
  if (!role) throw new Error(`Role ${key} missing — run the database seed`)
  return role.id
}

export async function register(input: RegisterInput, meta: ClientMeta) {
  const existing = await prisma.user.findFirst({
    where: { OR: [{ email: input.email }, { phone: input.phone }] },
    select: { email: true },
  })
  if (existing) {
    throw conflict(existing.email === input.email ? "An account with this email already exists" : "An account with this phone number already exists")
  }

  const passwordHash = await hashPassword(input.password)

  const userId = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { email: input.email, phone: input.phone, fullName: input.fullName, passwordHash, countryCode: DEFAULT_COUNTRY },
      select: { id: true },
    })

    let companyId: string | null = null
    if (input.accountType === "TRANSPORT_COMPANY" || input.accountType === "SUPPLIER" || input.accountType === "TRUCK_OWNER") {
      const isOwner = input.accountType === "TRUCK_OWNER"
      const city = isOwner ? input.business.city : input.company.city
      const address = await tx.location.create({
        data: { addressLine: city, city, countryCode: DEFAULT_COUNTRY },
        select: { id: true },
      })
      const company = await tx.company.create({
        data: {
          type: input.accountType === "SUPPLIER" ? "MATERIAL_SUPPLIER" : isOwner ? "OWNER_OPERATOR" : "TRANSPORT_COMPANY",
          legalName: isOwner ? input.fullName : input.company.legalName,
          tradingName: isOwner ? (input.business.tradingName ?? null) : null,
          registrationNumber: isOwner ? (input.business.registrationNumber ?? null) : input.company.registrationNumber,
          phone: isOwner ? input.phone : input.company.phone,
          email: isOwner ? input.email : (input.company.email ?? input.email),
          countryCode: DEFAULT_COUNTRY,
          addressId: address.id,
          verificationStatus: "PENDING",
        },
        select: { id: true },
      })
      companyId = company.id
      await tx.companyMember.create({ data: { companyId, userId: user.id, role: "OWNER" } })
    }

    await tx.userRole.create({ data: { userId: user.id, roleId: await roleId(tx, roleFor[input.accountType]), companyId } })

    // A truck owner who also drives gets a driver profile.
    const licence = input.accountType === "TRUCK_OWNER" ? input.driver : undefined
    if (licence) {
      await tx.driver.create({
        data: {
          userId: user.id,
          companyId,
          licenceNumber: licence.licenceNumber,
          licenceCategories: licence.licenceCategories,
          licenceExpiresAt: licence.licenceExpiresAt,
          nationalIdNumber: licence.nationalIdNumber ?? null,
          licenceCountry: DEFAULT_COUNTRY,
        },
      })
      // A truck owner who drives also gets the driver experience.
      if (input.accountType === "TRUCK_OWNER") {
        await tx.userRole.create({ data: { userId: user.id, roleId: await roleId(tx, "DRIVER"), companyId } })
      }
    }

    await audit({ actorId: user.id, action: "auth.register", entityType: "User", entityId: user.id, metadata: { accountType: input.accountType }, ipAddress: meta.ipAddress }, tx)
    return user.id
  })

  return startSession(userId, meta)
}

export async function login(email: string, password: string, meta: ClientMeta) {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, passwordHash: true, status: true } })
  const valid = await verifyPassword(user?.passwordHash ?? null, password)
  if (!user || !valid) {
    await audit({ actorId: user?.id ?? null, action: "auth.login_failed", entityType: "User", entityId: user?.id, ipAddress: meta.ipAddress })
    throw new AppError("UNAUTHENTICATED", "Email or password is incorrect")
  }
  if (user.status !== "ACTIVE") throw new AppError("FORBIDDEN", "This account is not active. Contact TumaLink support.")
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
  await audit({ actorId: user.id, action: "auth.login", entityType: "User", entityId: user.id, ipAddress: meta.ipAddress })
  return startSession(user.id, meta)
}

export async function startSession(userId: string, meta: ClientMeta, familyId: string = randomUUID()) {
  const { token, tokenHash } = createRefreshToken()
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash,
      familyId,
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  })
  const roles = await rolesForUser(userId)
  return {
    refreshToken: token,
    accessToken: signAccessToken({ userId, roles, sessionId: familyId }),
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    user: await getSessionUser(userId),
  }
}

/**
 * Rotates a refresh token. Presenting a token that was already rotated means it was copied:
 * the whole sign-in family is revoked.
 */
export async function refresh(token: string | undefined, meta: ClientMeta) {
  if (!token) throw new AppError("UNAUTHENTICATED", "Sign in required")
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(token) },
    select: { id: true, userId: true, familyId: true, expiresAt: true, revokedAt: true, replacedAt: true, user: { select: { status: true } } },
  })
  if (!stored) throw new AppError("UNAUTHENTICATED", "Sign in required")

  if (stored.revokedAt || stored.replacedAt) {
    await prisma.refreshToken.updateMany({ where: { familyId: stored.familyId, revokedAt: null }, data: { revokedAt: new Date() } })
    await audit({ actorId: stored.userId, action: "auth.refresh_reuse_detected", entityType: "RefreshToken", entityId: stored.id, ipAddress: meta.ipAddress })
    throw new AppError("UNAUTHENTICATED", "Your session ended. Please sign in again.")
  }
  if (stored.expiresAt < new Date() || stored.user.status !== "ACTIVE") {
    throw new AppError("UNAUTHENTICATED", "Your session ended. Please sign in again.")
  }

  // Mark as replaced atomically so two concurrent refreshes can't both succeed.
  const claimed = await prisma.refreshToken.updateMany({ where: { id: stored.id, replacedAt: null, revokedAt: null }, data: { replacedAt: new Date() } })
  if (claimed.count !== 1) throw new AppError("UNAUTHENTICATED", "Your session ended. Please sign in again.")

  return startSession(stored.userId, meta, stored.familyId)
}

export async function logout(token: string | undefined) {
  if (!token) return
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(token) }, select: { familyId: true } })
  if (stored) await prisma.refreshToken.updateMany({ where: { familyId: stored.familyId, revokedAt: null }, data: { revokedAt: new Date() } })
}
