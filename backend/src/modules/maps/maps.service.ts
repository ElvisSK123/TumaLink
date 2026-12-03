import { env } from "../../config/env.ts"
import { AppError } from "../../lib/errors.ts"
import { logger } from "../../lib/logger.ts"
import { MapboxProvider } from "./mapbox.provider.ts"
import type { LatLng, MapsProvider, PlaceResult, RouteResult } from "./maps.types.ts"

let provider: MapsProvider | null | undefined

/** The configured provider, or null when maps are switched off. Tests can swap it with setMapsProvider. */
export function mapsProvider(): MapsProvider | null {
  if (provider !== undefined) return provider
  if (env.MAPS_PROVIDER === "mapbox" && env.MAPBOX_ACCESS_TOKEN) provider = new MapboxProvider(env.MAPBOX_ACCESS_TOKEN)
  else {
    if (env.MAPS_PROVIDER === "mapbox") logger.warn("MAPS_PROVIDER=mapbox but MAPBOX_ACCESS_TOKEN is empty — maps disabled")
    provider = null
  }
  return provider
}

export function setMapsProvider(p: MapsProvider | null) {
  provider = p
  cache.clear()
}

export function requireMaps(): MapsProvider {
  const p = mapsProvider()
  if (!p) throw new AppError("SERVICE_UNAVAILABLE", "Maps aren't configured yet. Type the address instead.")
  return p
}

// Small in-memory cache: identical searches and routes are common (same depots, same quarries).
// Swap for Redis when running more than one API instance.
const TTL_MS = 10 * 60_000
const MAX_ENTRIES = 2000
const cache = new Map<string, { at: number; value: unknown }>()
async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T
  const value = await fn()
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string)
  cache.set(key, { at: Date.now(), value })
  return value
}

const round = (n: number) => Math.round(n * 1e5) / 1e5

export const searchPlaces = (query: string, countries: string[], proximity?: LatLng): Promise<PlaceResult[]> =>
  cached(`s|${countries.join(",")}|${query.toLowerCase()}|${proximity ? `${round(proximity.lat)},${round(proximity.lng)}` : ""}`, () => requireMaps().search(query, { countries, proximity }))

export const reversePlace = (p: LatLng) => cached(`r|${round(p.lat)},${round(p.lng)}`, () => requireMaps().reverse(p))

export const drivingRoute = (from: LatLng, to: LatLng): Promise<RouteResult | null> =>
  cached(`d|${round(from.lat)},${round(from.lng)}|${round(to.lat)},${round(to.lng)}`, () => requireMaps().route(from, to))

/** Route if maps are configured; null (never a guess) if not or if the provider fails. */
export async function tryRoute(from: LatLng, to: LatLng): Promise<RouteResult | null> {
  if (!mapsProvider()) return null
  try {
    return await drivingRoute(from, to)
  } catch (err) {
    logger.warn({ err }, "route lookup failed")
    return null
  }
}
