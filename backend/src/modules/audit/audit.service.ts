import type { Prisma } from "../../generated/prisma/client.ts"
import { prisma } from "../../lib/prisma.ts"
import { logger } from "../../lib/logger.ts"

type Tx = Prisma.TransactionClient

export interface AuditInput {
  actorId: string | null
  action: string
  entityType: string
  entityId?: string | null
  metadata?: Prisma.InputJsonValue
  ipAddress?: string | null
}

/** Records a security-relevant or administrative action. Pass `tx` to write inside a transaction. */
export async function audit(input: AuditInput, tx: Tx = prisma) {
  try {
    await tx.auditLog.create({
      data: {
        actorId: input.actorId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        metadata: input.metadata,
        ipAddress: input.ipAddress ?? null,
      },
    })
  } catch (err) {
    // Inside a transaction we must fail loudly; outside, never let audit logging break the request.
    if (tx !== prisma) throw err
    logger.error({ err, action: input.action }, "failed to write audit log")
  }
}
