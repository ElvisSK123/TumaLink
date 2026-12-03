import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api/client"

/** Public browser token (pk.…). Address search and routes go through the API with the server's own token. */
export const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN?.trim() || ""
export const mapDisplayEnabled = MAPBOX_TOKEN.startsWith("pk.")

/** Whether the API has a maps provider (address search, routes, ETA). */
export const useMapsStatus = () =>
  useQuery({ queryKey: ["maps", "status"], queryFn: () => api<{ enabled: boolean; provider: string | null }>("/maps/status"), staleTime: 10 * 60_000 })

export interface PlaceResult {
  placeId: string
  label: string
  addressLine: string
  city: string
  district: string | null
  countryCode: string
  lat: number
  lng: number
}

export interface RouteResult {
  distanceKm: number
  durationMinutes: number
  geometry: [number, number][]
}

export function useRoute(from: { lat: number; lng: number } | null, to: { lat: number; lng: number } | null, enabled = true) {
  return useQuery({
    queryKey: ["maps", "route", from?.lat, from?.lng, to?.lat, to?.lng],
    queryFn: () => api<{ route: RouteResult }>("/maps/route", { query: { fromLat: from!.lat, fromLng: from!.lng, toLat: to!.lat, toLng: to!.lng } }).then((r) => r.route),
    enabled: enabled && !!from && !!to,
    staleTime: 30 * 60_000,
    retry: false,
  })
}

export function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h} h ${m} min` : `${h} h`
}
