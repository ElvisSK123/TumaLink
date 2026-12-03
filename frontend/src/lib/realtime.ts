import { io, type Socket } from "socket.io-client"
import { getAccessToken, refreshSession } from "@/lib/api/client"

let socket: Socket | null = null

/**
 * One shared Socket.IO connection for live tracking, authenticated with the in-memory access token.
 * When the token expires the server refuses the handshake; we refresh once and reconnect.
 */
export function getSocket(): Socket {
  if (socket) return socket
  socket = io(import.meta.env.VITE_API_URL ?? "", {
    path: "/socket.io",
    transports: ["websocket", "polling"],
    auth: (cb) => cb({ token: getAccessToken() }),
    reconnectionDelayMax: 10_000,
  })
  socket.on("connect_error", async (err) => {
    if (err.message !== "UNAUTHENTICATED") return
    const session = await refreshSession()
    if (session) socket?.connect()
  })
  return socket
}

export function closeSocket() {
  socket?.disconnect()
  socket = null
}

/** Emits with an acknowledgement and resolves with the server's reply. */
export function emitAck<T = { ok: boolean; error?: string }>(event: string, data: unknown, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    getSocket()
      .timeout(timeoutMs)
      .emit(event, data, (err: Error | null, res: T) => (err ? reject(err) : resolve(res)))
  })
}
