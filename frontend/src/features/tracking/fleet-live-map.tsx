import { useEffect, useMemo } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Radio } from "lucide-react"
import { api } from "@/lib/api/client"
import { emitAck, getSocket } from "@/lib/realtime"
import { formatDateTime, tripStatusLabel } from "@/lib/format"
import type { TripStatus } from "@/types/domain"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { MapView, type MapMarker } from "@/components/maps/map-view"

interface FleetTrip {
  id: string
  status: TripStatus
  vehicle: { registrationNumber: string }
  driver: { user: { fullName: string } }
  booking: { id: string; reference: string; dropoffLocation: { city: string | null } }
  latest: { lat: number; lng: number; recordedAt: string; speedKph: number | null } | null
}

/** Every vehicle on an active trip, moving live as drivers share their location. */
export function FleetLiveMap() {
  const qc = useQueryClient()
  const key = ["fleet-live"]
  const q = useQuery({ queryKey: key, queryFn: () => api<{ items: FleetTrip[] }>("/trips/fleet/live"), refetchInterval: 120_000 })

  useEffect(() => {
    const socket = getSocket()
    const join = () => void emitAck("fleet:watch", {}).catch(() => undefined)
    const onLocation = (p: { tripId: string; lat: number; lng: number; recordedAt: string; speedKph: number | null; status: TripStatus }) => {
      qc.setQueryData<{ items: FleetTrip[] }>(key, (old) => {
        if (!old) return old
        if (!old.items.some((t) => t.id === p.tripId)) {
          void qc.invalidateQueries({ queryKey: key })
          return old
        }
        return { items: old.items.map((t) => (t.id === p.tripId ? { ...t, status: p.status, latest: { lat: p.lat, lng: p.lng, recordedAt: p.recordedAt, speedKph: p.speedKph } } : t)) }
      })
    }
    const onStatus = () => void qc.invalidateQueries({ queryKey: key })
    if (socket.connected) join()
    socket.on("connect", join)
    socket.on("trip:location", onLocation)
    socket.on("trip:status", onStatus)
    return () => {
      socket.off("connect", join)
      socket.off("trip:location", onLocation)
      socket.off("trip:status", onStatus)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc])

  const items = q.data?.items ?? []
  const located = items.filter((t) => t.latest)
  const markers = useMemo<MapMarker[]>(
    () => located.map((t) => ({ id: t.id, kind: "truck" as const, lat: t.latest!.lat, lng: t.latest!.lng, label: `${t.vehicle.registrationNumber}, ${t.driver.user.fullName}, ${tripStatusLabel[t.status]}` })),
    [located],
  )
  if (!items.length) return null

  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Radio className="size-4" /> Live fleet
        </CardTitle>
        <CardDescription>
          {located.length} of {items.length} active trip{items.length === 1 ? "" : "s"} sharing location
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <MapView markers={markers} className="h-80" fitKey={located.map((t) => t.id).join(",")} ariaLabel="Live map of your trucks" />
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {items.map((t) => (
            <li key={t.id} className="flex justify-between gap-2 rounded-md bg-muted/40 px-3 py-1.5">
              <span>
                <span className="num font-medium">{t.vehicle.registrationNumber}</span> · {t.driver.user.fullName}
              </span>
              <span className="text-xs text-muted-foreground">{t.latest ? `updated ${formatDateTime(t.latest.recordedAt)}` : "not sharing"}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
