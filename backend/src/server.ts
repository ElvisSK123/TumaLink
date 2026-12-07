import { createServer } from "node:http"
import { createApp } from "./app.ts"
import { env } from "./config/env.ts"
import { logger } from "./lib/logger.ts"
import { prisma } from "./lib/prisma.ts"
import { createTrackingServer } from "./modules/tracking/tracking.socket.ts"
import { startPaymentPoller, stopPaymentPoller } from "./modules/payments/payments.service.ts"
import { startDeliveryWorker, stopDeliveryWorker } from "./modules/notifications/delivery.worker.ts"
import { emailProvider, smsProvider } from "./modules/notifications/channels/index.ts"

const server = createServer(createApp())
const io = createTrackingServer(server)
startPaymentPoller()
startDeliveryWorker()

server.listen(env.PORT, () => {
  logger.info({ email: emailProvider()?.name ?? "off", sms: smsProvider()?.name ?? "off" }, "notification channels")
  if (env.PAYMENTS_TEST_MODE) logger.warn("PAYMENTS_TEST_MODE is on: customers can mark bookings paid without money. Turn it off before real launch.")
  logger.info(`TumaLink API listening on http://localhost:${env.PORT} (docs: /api/docs)`)
})

async function shutdown(signal: string) {
  logger.info({ signal }, "shutting down")
  stopPaymentPoller()
  stopDeliveryWorker()
  void io.close()
  server.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on("SIGINT", () => void shutdown("SIGINT"))
process.on("SIGTERM", () => void shutdown("SIGTERM"))
