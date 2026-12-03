import { Route as RouteIcon } from "lucide-react"
import { formatDuration, useMapsStatus, useRoute } from "@/lib/maps"
import { MapView } from "./map-view"

type Point = { lat: number; lng: number; label: string }

/** Map with both stops and the driving route, plus distance and time from the maps provider. */
export function RoutePreview({ from, to, className = "h-64" }: { from: Point | null; to: Point | null; className?: string }) {
  const status = useMapsStatus()
  const route = useRoute(from, to, !!status.data?.enabled)
  if (!status.data?.enabled || (!from && !to)) return null
  const markers = [
    ...(from ? [{ id: "pickup", kind: "pickup" as const, lat: from.lat, lng: from.lng, label: `Pickup: ${from.label}` }] : []),
    ...(to ? [{ id: "dropoff", kind: "dropoff" as const, lat: to.lat, lng: to.lng, label: `Delivery: ${to.label}` }] : []),
  ]
  return (
    <div className="grid gap-2">
      <MapView markers={markers} route={route.data?.geometry} className={className} fitKey={`${from?.lat},${from?.lng},${to?.lat},${to?.lng},${route.data ? 1 : 0}`} ariaLabel="Route preview map" />
      <p className="flex items-center gap-1.5 text-sm" aria-live="polite">
        <RouteIcon className="size-4 text-muted-foreground" />
        {!from || !to ? (
          <span className="text-muted-foreground">Pick both addresses from the search to see the route.</span>
        ) : route.isPending ? (
          <span className="text-muted-foreground">Finding the driving route…</span>
        ) : route.data ? (
          <span>
            <span className="num font-medium">{route.data.distanceKm.toLocaleString("en", { maximumFractionDigits: 1 })} km</span> by road · about{" "}
            <span className="num font-medium">{formatDuration(route.data.durationMinutes)}</span> driving
          </span>
        ) : (
          <span className="text-muted-foreground">No driving route found between these points.</span>
        )}
      </p>
    </div>
  )
}
