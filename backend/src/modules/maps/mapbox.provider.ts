import { AppError } from "../../lib/errors.ts"
import type { LatLng, MapsProvider, PlaceResult, RouteResult } from "./maps.types.ts"

const BASE = "https://api.mapbox.com"

/** Subset of a Mapbox Geocoding v6 feature that we read. */
export interface MapboxFeature {
  id?: string
  geometry?: { coordinates?: [number, number] }
  properties?: {
    mapbox_id?: string
    name?: string
    name_preferred?: string
    full_address?: string
    place_formatted?: string
    coordinates?: { longitude?: number; latitude?: number }
    context?: Record<string, { name?: string; country_code?: string } | undefined>
  }
}

/** Turns a Mapbox feature into a TumaLink place. Exported for tests. */
export function toPlace(f: MapboxFeature): PlaceResult | null {
  const p = f.properties ?? {}
  const lng = p.coordinates?.longitude ?? f.geometry?.coordinates?.[0]
  const lat = p.coordinates?.latitude ?? f.geometry?.coordinates?.[1]
  if (typeof lat !== "number" || typeof lng !== "number") return null
  const ctx = p.context ?? {}
  const name = p.name_preferred ?? p.name ?? ""
  const city = ctx.place?.name ?? ctx.locality?.name ?? ctx.district?.name ?? ctx.region?.name ?? name
  const district = ctx.district?.name ?? ctx.locality?.name ?? ctx.neighborhood?.name ?? null
  return {
    placeId: p.mapbox_id ?? f.id ?? `${lat},${lng}`,
    label: p.full_address ?? [name, p.place_formatted].filter(Boolean).join(", "),
    addressLine: name || p.full_address || city,
    city,
    district: district && district !== city ? district : null,
    countryCode: (ctx.country?.country_code ?? "").toUpperCase() || "RW",
    lat,
    lng,
  }
}

/** Turns a Mapbox Directions v5 response into a route. Exported for tests. */
export function toRoute(body: { routes?: { distance?: number; duration?: number; geometry?: { coordinates?: [number, number][] } }[] }): RouteResult | null {
  const r = body.routes?.[0]
  if (!r || typeof r.distance !== "number" || typeof r.duration !== "number") return null
  return {
    distanceKm: Math.round(r.distance / 10) / 100,
    durationMinutes: Math.max(1, Math.round(r.duration / 60)),
    geometry: r.geometry?.coordinates ?? [],
  }
}

export class MapboxProvider implements MapsProvider {
  readonly name = "mapbox"
  private readonly token: string
  private readonly fetchImpl: typeof fetch

  constructor(token: string, fetchImpl: typeof fetch = fetch) {
    this.token = token
    this.fetchImpl = fetchImpl
  }

  private async get<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = new URL(path, BASE)
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
    url.searchParams.set("access_token", this.token)
    const res = await this.fetchImpl(url, { signal: AbortSignal.timeout(8000) })
    if (res.status === 401 || res.status === 403) throw new AppError("INTERNAL", "The maps provider rejected TumaLink's token")
    if (res.status === 429) throw new AppError("RATE_LIMITED", "Map searches are temporarily limited. Try again in a minute.")
    if (!res.ok) throw new AppError("INTERNAL", `Maps provider error (${res.status})`)
    return (await res.json()) as T
  }

  async search(query: string, { countries, proximity, limit = 6 }: { countries: string[]; proximity?: LatLng; limit?: number }) {
    const body = await this.get<{ features?: MapboxFeature[] }>("/search/geocode/v6/forward", {
      q: query,
      country: countries.map((c) => c.toLowerCase()).join(","),
      language: "en",
      limit: String(limit),
      autocomplete: "true",
      ...(proximity ? { proximity: `${proximity.lng},${proximity.lat}` } : {}),
    })
    return (body.features ?? []).map(toPlace).filter((p): p is PlaceResult => p !== null)
  }

  async reverse({ lat, lng }: LatLng) {
    const body = await this.get<{ features?: MapboxFeature[] }>("/search/geocode/v6/reverse", { longitude: String(lng), latitude: String(lat), language: "en", limit: "1" })
    return body.features?.[0] ? toPlace(body.features[0]) : null
  }

  async route(from: LatLng, to: LatLng) {
    const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`
    const body = await this.get<Parameters<typeof toRoute>[0]>(`/directions/v5/mapbox/driving/${coords}`, { geometries: "geojson", overview: "simplified" })
    return toRoute(body)
  }
}
