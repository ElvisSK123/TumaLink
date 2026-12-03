import type { Server } from "socket.io"

/**
 * Small indirection so services can broadcast without importing the Socket.IO server
 * (and so tests and REST-only setups work when no socket server is running).
 */
let io: Server | null = null
export const attachHub = (server: Server | null) => {
  io = server
}

export const tripRoom = (tripId: string) => `trip:${tripId}`
export const companyRoom = (companyId: string) => `company:${companyId}`

export function broadcastLocation(companyId: string, payload: { tripId: string } & Record<string, unknown>) {
  io?.to(tripRoom(payload.tripId)).to(companyRoom(companyId)).emit("trip:location", payload)
}

export function broadcastTripStatus(companyId: string, payload: { tripId: string; status: string; bookingId: string }) {
  io?.to(tripRoom(payload.tripId)).to(companyRoom(companyId)).emit("trip:status", payload)
}
