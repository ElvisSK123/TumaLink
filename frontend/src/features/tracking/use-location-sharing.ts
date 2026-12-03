import { useCallback, useEffect, useRef, useState } from "react"
import { api } from "@/lib/api/client"
import { emitAck, getSocket } from "@/lib/realtime"

export type SharingState = "off" | "waiting" | "starting" | "sharing" | "denied" | "unavailable" | "error"
const SEND_EVERY_MS = 10_000
const PREF_KEY = "tumalink.share-location"

/**
 * Driver location sharing: browser GPS → Socket.IO (falls back to REST when the socket is down).
 * Only runs while the driver has it switched on; the server ignores fixes outside an active trip.
 */
export function useLocationSharing(tripId: string, active: boolean) {
  const [state, setState] = useState<SharingState>("off")
  const [lastSentAt, setLastSentAt] = useState<Date | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const watchId = useRef<number | null>(null)
  const lastSend = useRef(0)
  // Positions are only sent while the trip is under way; before that the GPS waits quietly.
  const activeRef = useRef(active)
  activeRef.current = active

  const stop = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
    watchId.current = null
    setState("off")
  }, [])

  const send = useCallback(
    async (pos: GeolocationPosition) => {
      if (!activeRef.current) {
        setState("waiting")
        return
      }
      if (Date.now() - lastSend.current < SEND_EVERY_MS) return
      lastSend.current = Date.now()
      const body = {
        tripId,
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyMeters: pos.coords.accuracy,
        ...(pos.coords.speed != null && pos.coords.speed >= 0 ? { speedKph: Math.min(300, pos.coords.speed * 3.6) } : {}),
        ...(pos.coords.heading != null && !Number.isNaN(pos.coords.heading) ? { heading: pos.coords.heading } : {}),
      }
      try {
        const socket = getSocket()
        const res: { ok: boolean; error?: string } = socket.connected
          ? await emitAck<{ ok: boolean; error?: string }>("location:update", body)
          : await api(`/trips/${tripId}/location`, { method: "POST", body: { ...body, tripId: undefined } }).then(() => ({ ok: true }))
        if (!res.ok) throw new Error(res.error ?? "Rejected")
        setLastSentAt(new Date())
        setState("sharing")
        setMessage(null)
      } catch (err) {
        setMessage(err instanceof Error ? err.message : "Couldn't send location")
        setState("error")
      }
    },
    [tripId],
  )

  const start = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setState("unavailable")
      return
    }
    localStorage.setItem(PREF_KEY, "on")
    setState("starting")
    lastSend.current = 0
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => void send(pos),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setState("denied")
          stop()
          setState("denied")
        } else {
          setState("error")
          setMessage("Waiting for a GPS signal…")
        }
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 30_000 },
    )
  }, [send, stop])

  const toggle = useCallback(
    (on: boolean) => {
      if (on) start()
      else {
        localStorage.setItem(PREF_KEY, "off")
        stop()
      }
    },
    [start, stop],
  )

  // Resume automatically for drivers who left sharing on. When the trip starts, send the next fix immediately.
  useEffect(() => {
    if (active && watchId.current === null && localStorage.getItem(PREF_KEY) === "on") start()
    if (active) lastSend.current = 0
  }, [active, start])
  useEffect(() => () => stop(), [stop])

  return { state, lastSentAt, message, toggle, sharing: watchId.current !== null || state === "sharing" || state === "starting" }
}
