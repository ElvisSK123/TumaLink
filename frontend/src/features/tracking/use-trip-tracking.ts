import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api/client"
import { emitAck, getSocket } from "@/lib/realtime"
import type { TripStatus } from "@/types/domain"

export interface TrackPoint {
  lat: number
  lng: number
  accuracyMeters: number | null
  speedKph: number | null
  heading: number | null
  recordedAt: string
}
export interface Eta {
  minutes: number
  distanceKm: number
  target: "pickup" | "delivery"
}
interface Track {
  status: TripStatus
  live: boolean
  latest: TrackPoint | null
  path: TrackPoint[]
  eta: Eta | null
}

/** Loads a trip's recorded path, then follows it live over Socket.IO. */
export function useTripTracking(tripId: string | null) {
  const qc = useQueryClient()
  const key = ["trip-track", tripId]
  const q = useQuery({ queryKey: key, queryFn: () => api<Track>(`/trips/${tripId}/track`), enabled: !!tripId })
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    if (!tripId) return
    const socket = getSocket()
    const watch = () => void emitAck("trip:watch", { tripId }).then((r) => setConnected(r.ok)).catch(() => setConnected(false))
    const onLocation = (p: TrackPoint & { tripId: string; status: TripStatus; eta: Eta | null }) => {
      if (p.tripId !== tripId) return
      qc.setQueryData<Track>(key, (old) => {
        const point = { lat: p.lat, lng: p.lng, accuracyMeters: p.accuracyMeters, speedKph: p.speedKph, heading: p.heading, recordedAt: p.recordedAt }
        return { status: p.status, live: true, latest: point, path: [...(old?.path ?? []), point].slice(-300), eta: p.eta ?? old?.eta ?? null }
      })
    }
    const onStatus = (s: { tripId: string; status: TripStatus; bookingId: string }) => {
      if (s.tripId !== tripId) return
      void qc.invalidateQueries({ queryKey: key })
      void qc.invalidateQueries({ queryKey: ["bookings", "detail", s.bookingId] })
    }
    const onDisconnect = () => setConnected(false)
    if (socket.connected) watch()
    socket.on("connect", watch)
    socket.on("disconnect", onDisconnect)
    socket.on("trip:location", onLocation)
    socket.on("trip:status", onStatus)
    return () => {
      socket.emit("trip:unwatch", { tripId })
      socket.off("connect", watch)
      socket.off("disconnect", onDisconnect)
      socket.off("trip:location", onLocation)
      socket.off("trip:status", onStatus)
    }
    // key is derived from tripId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, qc])

  return { ...q, connected }
}
