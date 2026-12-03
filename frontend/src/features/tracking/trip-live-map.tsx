import { useMemo } from "react"
import { Clock3, Radio, Route as RouteIcon } from "lucide-react"
import { MapView, type MapMarker } from "@/components/maps/map-view"
import { formatDuration, useMapsStatus, useRoute } from "@/lib/maps"
import { formatDateTime } from "@/lib/format"
import type { BookingDetail } from "@/types/domain"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Pill } from "@/components/shared/status-badge"
import { useTripTracking } from "./use-trip-tracking"

const point = (p: { latitude?: string | number | null; longitude?: string | number | null }) =>
  p.latitude != null && p.longitude != null ? { lat: Number(p.latitude), lng: Number(p.longitude) } : null

function ago(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  return formatDateTime(iso)
}

/** Booking map: both stops, the planned road route and — during the trip — the truck's live position and ETA. */
export function TripLiveMap({ booking }: { booking: BookingDetail }) {
  const maps = useMapsStatus()
  const pickup = point(booking.pickupLocation)
  const dropoff = point(booking.dropoffLocation)
  const planned = useRoute(pickup, dropoff, !!maps.data?.enabled)
  const tracking = useTripTracking(booking.trip?.id ?? null)
  const track = tracking.data
  const latest = track?.latest ?? null

  const markers = useMemo<MapMarker[]>(
    () => [
      ...(pickup ? [{ id: "pickup", kind: "pickup" as const, ...pickup, label: `Pickup: ${booking.pickupLocation.addressLine}` }] : []),
      ...(dropoff ? [{ id: "dropoff", kind: "dropoff" as const, ...dropoff, label: `Delivery: ${booking.dropoffLocation.addressLine}` }] : []),
      ...(latest && track?.live ? [{ id: "truck", kind: "truck" as const, lat: latest.lat, lng: latest.lng, heading: latest.heading, label: `Truck ${booking.trip?.vehicle.registrationNumber ?? ""}, updated ${ago(latest.recordedAt)}` }] : []),
    ],
    [pickup?.lat, pickup?.lng, dropoff?.lat, dropoff?.lng, latest, track?.live, booking.pickupLocation.addressLine, booking.dropoffLocation.addressLine, booking.trip?.vehicle.registrationNumber],
  )

  if (!pickup && !dropoff && !latest) return null
  const live = !!track?.live
  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Map
          {live && latest && (
            <Pill tone="success">
              <Radio className="size-3" /> Live
            </Pill>
          )}
        </CardTitle>
        <CardDescription aria-live="polite">
          {live && latest ? (
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>Truck position updated {ago(latest.recordedAt)}{latest.speedKph != null && ` · ${latest.speedKph} km/h`}</span>
              {track?.eta && (
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <Clock3 className="size-3.5" /> About {formatDuration(track.eta.minutes)} to {track.eta.target} ({track.eta.distanceKm.toLocaleString("en", { maximumFractionDigits: 1 })} km)
                </span>
              )}
            </span>
          ) : live ? (
            "Waiting for the driver's first location. The driver has to switch on location sharing."
          ) : booking.trip?.status === "DELIVERED" ? (
            "Trip finished. Live location is no longer shared."
          ) : planned.data ? (
            <span className="inline-flex items-center gap-1">
              <RouteIcon className="size-3.5" />
              {planned.data.distanceKm.toLocaleString("en", { maximumFractionDigits: 1 })} km by road · about {formatDuration(planned.data.durationMinutes)} driving
            </span>
          ) : (
            "Planned route"
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <MapView markers={markers} route={planned.data?.geometry} className="h-80" fitKey={`${pickup?.lat}-${dropoff?.lat}-${planned.data ? 1 : 0}-${latest ? 1 : 0}`} ariaLabel={`Map of booking ${booking.reference}`} />
        {!pickup || !dropoff ? <p className="mt-2 text-xs text-muted-foreground">One of the addresses was typed rather than picked on the map, so it isn't pinned.</p> : null}
      </CardContent>
    </Card>
  )
}
