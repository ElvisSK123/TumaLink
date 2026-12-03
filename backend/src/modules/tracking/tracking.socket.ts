import type { Server as HttpServer } from "node:http"
import { Server } from "socket.io"
import { z } from "zod"
import { env } from "../../config/env.ts"
import { AppError } from "../../lib/errors.ts"
import { logger } from "../../lib/logger.ts"
import { prisma } from "../../lib/prisma.ts"
import { verifyAccessToken } from "../auth/tokens.ts"
import { permissionsForRoles } from "../rbac/rbac.service.ts"
import { attachHub, companyRoom, tripRoom } from "./tracking.hub.ts"
import { canWatchTrip, recordLocation } from "./tracking.service.ts"

const locationSchema = z.object({
  tripId: z.string().uuid(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(100_000).optional(),
  speedKph: z.number().min(0).max(300).optional(),
  heading: z.number().min(0).max(360).optional(),
})

type Ack = (res: { ok: true; data?: unknown } | { ok: false; error: string }) => void
const fail = (ack: Ack | undefined, err: unknown) => ack?.({ ok: false, error: err instanceof AppError ? err.message : err instanceof z.ZodError ? "Invalid data" : "Something went wrong" })

/**
 * Live tracking over Socket.IO, authenticated with the same short-lived access token as the REST API.
 *   client → "trip:watch" {tripId}        join a trip's live updates (customer, operator, supplier, admin, driver)
 *   client → "fleet:watch"                join all live trips of your company (managers)
 *   driver → "location:update" {…}        send a GPS fix for your active trip
 *   server → "trip:location" / "trip:status"
 */
export function createTrackingServer(httpServer: HttpServer) {
  const io = new Server(httpServer, { cors: { origin: env.CORS_ORIGINS, credentials: true }, serveClient: false })

  io.use((socket, next) => {
    const token = typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : null
    if (!token) return next(new Error("UNAUTHENTICATED"))
    try {
      socket.data.auth = verifyAccessToken(token)
      next()
    } catch {
      next(new Error("UNAUTHENTICATED"))
    }
  })

  io.on("connection", (socket) => {
    const auth = socket.data.auth as { userId: string; roles: string[] }
    // Per-socket flood guard: at most 1 location message per second.
    let lastLocationAt = 0

    socket.on("trip:watch", async (raw: unknown, ack?: Ack) => {
      try {
        const { tripId } = z.object({ tripId: z.string().uuid() }).parse(raw)
        if (!(await canWatchTrip(auth.userId, auth.roles, tripId))) throw new AppError("FORBIDDEN", "You can't follow this trip")
        await socket.join(tripRoom(tripId))
        ack?.({ ok: true })
      } catch (err) {
        fail(ack, err)
      }
    })

    socket.on("trip:unwatch", async (raw: unknown) => {
      const parsed = z.object({ tripId: z.string().uuid() }).safeParse(raw)
      if (parsed.success) await socket.leave(tripRoom(parsed.data.tripId))
    })

    socket.on("fleet:watch", async (_raw: unknown, ack?: Ack) => {
      try {
        if (!(await permissionsForRoles(auth.roles)).has("trips:dispatch")) throw new AppError("FORBIDDEN", "Only fleet managers can watch the fleet")
        const companies = await prisma.companyMember.findMany({ where: { userId: auth.userId, role: { in: ["OWNER", "MANAGER", "DISPATCHER"] } }, select: { companyId: true } })
        for (const c of companies) await socket.join(companyRoom(c.companyId))
        ack?.({ ok: true })
      } catch (err) {
        fail(ack, err)
      }
    })

    socket.on("location:update", async (raw: unknown, ack?: Ack) => {
      try {
        if (Date.now() - lastLocationAt < 1000) throw new AppError("RATE_LIMITED", "Too many updates")
        lastLocationAt = Date.now()
        const { tripId, ...point } = locationSchema.parse(raw)
        const result = await recordLocation(auth.userId, tripId, point)
        ack?.({ ok: true, data: { stored: result.stored, eta: result.eta } })
      } catch (err) {
        fail(ack, err)
      }
    })
  })

  attachHub(io)
  logger.info("live tracking (Socket.IO) ready")
  return io
}
