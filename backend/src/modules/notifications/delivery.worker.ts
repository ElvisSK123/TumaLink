import { env } from "../../config/env.ts"
import { logger } from "../../lib/logger.ts"
import { prisma } from "../../lib/prisma.ts"
import { emailProvider, smsProvider } from "./channels/index.ts"
import { DeliveryError } from "./channels/types.ts"
import { renderEmail } from "./render.ts"

export const MAX_ATTEMPTS = 5
/** Wait before attempt 2, 3, 4, 5. */
const BACKOFF_MINUTES = [1, 5, 15, 60]
/** A claimed message is hidden from other workers for this long, in case this one crashes mid-send. */
const LEASE_MS = 10 * 60_000

type Outcome = "sent" | "retry" | "failed" | "skipped" | "busy"

/** Sends queued emails/SMS that are due. Safe to run from several API instances at once. */
export async function processDueDeliveries(limit = 25) {
  const now = new Date()
  const due = await prisma.notificationDelivery.findMany({
    where: { status: "QUEUED", nextAttemptAt: { lte: now } },
    orderBy: { nextAttemptAt: "asc" },
    take: limit,
    select: { id: true },
  })
  const counts: Record<Outcome, number> = { sent: 0, retry: 0, failed: 0, skipped: 0, busy: 0 }
  for (const { id } of due) counts[await deliver(id, now)]++
  return counts
}

async function deliver(id: string, now: Date): Promise<Outcome> {
  // Claim it: only one worker wins the update.
  const claimed = await prisma.notificationDelivery.updateMany({
    where: { id, status: "QUEUED", nextAttemptAt: { lte: now } },
    data: { nextAttemptAt: new Date(now.getTime() + LEASE_MS) },
  })
  if (claimed.count === 0) return "busy"
  const d = await prisma.notificationDelivery.findUniqueOrThrow({ where: { id } })

  const provider = d.channel === "EMAIL" ? emailProvider() : d.channel === "SMS" ? smsProvider() : null
  if (!provider) {
    await prisma.notificationDelivery.update({ where: { id }, data: { status: "SKIPPED", lastError: `${d.channel === "SMS" ? "SMS" : "Email"} isn't set up on this server` } })
    return "skipped"
  }

  const attempts = d.attempts + 1
  try {
    const result =
      d.channel === "EMAIL"
        ? await emailProvider()!.send({ to: d.recipient, subject: d.subject ?? "TumaLink notification", ...renderEmail({ subject: d.subject ?? "TumaLink notification", body: d.body, webUrl: env.PUBLIC_WEB_URL }) })
        : await smsProvider()!.send({ to: d.recipient, text: d.body })
    await prisma.notificationDelivery.update({
      where: { id },
      data: { status: "SENT", attempts, sentAt: new Date(), provider: provider.name, providerMessageId: result.providerMessageId, lastError: null },
    })
    return "sent"
  } catch (err) {
    const permanent = err instanceof DeliveryError && err.permanent
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 500)
    const giveUp = permanent || attempts >= MAX_ATTEMPTS
    await prisma.notificationDelivery.update({
      where: { id },
      data: {
        status: giveUp ? "FAILED" : "QUEUED",
        attempts,
        provider: provider.name,
        lastError: message,
        nextAttemptAt: giveUp ? undefined : new Date(Date.now() + BACKOFF_MINUTES[Math.min(attempts - 1, BACKOFF_MINUTES.length - 1)] * 60_000),
      },
    })
    logger.warn({ deliveryId: id, channel: d.channel, attempts, permanent, err: message }, giveUp ? "notification delivery failed" : "notification delivery will be retried")
    return giveUp ? "failed" : "retry"
  }
}

let timer: NodeJS.Timeout | null = null
let running = false
export function startDeliveryWorker(intervalMs = 10_000) {
  if (timer) return
  timer = setInterval(() => {
    if (running) return
    running = true
    processDueDeliveries()
      .catch((err) => logger.error({ err }, "notification worker failed"))
      .finally(() => {
        running = false
      })
  }, intervalMs)
  timer.unref()
}
export function stopDeliveryWorker() {
  if (timer) clearInterval(timer)
  timer = null
}
