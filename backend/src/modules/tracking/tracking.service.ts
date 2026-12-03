import { Prisma } from "../../generated/prisma/client.ts"
import type { TripStatus } from "../../generated/prisma/client.ts"
import { conflict, forbidden, notFound } from "../../lib/errors.ts"
import { prisma } from "../../lib/prisma.ts"
import { tryRoute } from "../maps/maps.service.ts"
import { permissionsForRoles } from "../rbac/rbac.service.ts"
import { broadcastLocation } from "./tracking.hub.ts"

/** Location sharing only happens while the truck is actually working the trip. */
export const TRACKABLE: TripStatus[] = ["EN_ROUTE_TO_PICKUP", "LOADING", "IN_TRANSIT"]
const MIN_INTERVAL_MS = 10_000
const MIN_MOVE_METRES = 25
const ETA_REFRESH_MS = 60_000

export interface LocationInput {
  lat: number
  lng: number
  accuracyMeters?: number
  speedKph?: number
  heading?: number
}

/** Great-circle distance in metres — only used to skip storing near-identical points, never shown as road distance. */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6_371_000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Decides whether a user may watch a trip: its customer, the operator's managers, its driver, the supplier, or an admin. */
export async function canWatchTrip(userId: string, roles: string[], tripId: string) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    select: { id: true, companyId: true, driver: { select: { userId: true } }, booking: { select: { customerId: true, supplierCompanyId: true } } },
  })
  if (!trip) return null
  if (trip.booking.customerId === userId || trip.driver.userId === userId) return trip
  if ((await permissionsForRoles(roles)).has("admin:bookings")) return trip
  const member = await prisma.companyMember.findFirst({
    where: { userId, companyId: { in: [trip.companyId, ...(trip.booking.supplierCompanyId ? [trip.booking.supplierCompanyId] : [])] } },
    select: { companyId: true },
  })
  return member ? trip : null
}

const etaCache = new Map<string, { at: number; value: { minutes: number; distanceKm: number; target: "pickup" | "delivery" } | null }>()

/** Arrival estimate from the latest position to the next stop, via the maps provider. Null when maps are off. */
/** Forget cached ETAs for a trip (called when its status changes, e.g. the next stop becomes the delivery). */
export function clearTripEta(tripId: string) {
  for (const key of etaCache.keys()) if (key.startsWith(`${tripId}:`)) etaCache.delete(key)
}

export async function tripEta(tripId: string, from: { lat: number; lng: number }, status: TripStatus, force = false) {
  const target = status === "IN_TRANSIT" ? "delivery" : "pickup"
  // Cached per trip *and* destination, so switching from pickup to delivery never shows a stale estimate.
  const cacheKey = `${tripId}:${target}`
  const hit = etaCache.get(cacheKey)
  if (!force && hit && Date.now() - hit.at < ETA_REFRESH_MS) return hit.value
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    select: { booking: { select: { pickupLocation: { select: { latitude: true, longitude: true } }, dropoffLocation: { select: { latitude: true, longitude: true } } } } },
  })
  const place = target === "delivery" ? trip?.booking.dropoffLocation : trip?.booking.pickupLocation
  let value = null
  if (place?.latitude != null && place.longitude != null) {
    const route = await tryRoute(from, { lat: Number(place.latitude), lng: Number(place.longitude) })
    if (route) value = { minutes: route.durationMinutes, distanceKm: route.distanceKm, target: target as "pickup" | "delivery" }
  }
  etaCache.set(cacheKey, { at: Date.now(), value })
  return value
}

/** Stores (throttled) and broadcasts a driver's position for their active trip. */
export async function recordLocation(userId: string, tripId: string, p: LocationInput) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    select: { id: true, status: true, companyId: true, driver: { select: { userId: true } }, events: { where: { type: "LOCATION" }, orderBy: { recordedAt: "desc" }, take: 1, select: { latitude: true, longitude: true, recordedAt: true } } },
  })
  if (!trip) throw notFound("Trip")
  if (trip.driver.userId !== userId) throw forbidden("Only the assigned driver can share this trip's location")
  if (!TRACKABLE.includes(trip.status)) throw conflict("Location sharing starts when you head to pickup and stops at delivery")

  const now = new Date()
  const last = trip.events[0]
  const lastPoint = last?.latitude != null && last.longitude != null ? { lat: Number(last.latitude), lng: Number(last.longitude) } : null
  const store = !last || now.getTime() - last.recordedAt.getTime() >= MIN_INTERVAL_MS || (lastPoint && metresBetween(lastPoint, p) >= MIN_MOVE_METRES * 8)
  const moved = !lastPoint || metresBetween(lastPoint, p) >= MIN_MOVE_METRES

  if (store && moved) {
    await prisma.trackingEvent.create({
      data: {
        tripId,
        type: "LOCATION",
        latitude: new Prisma.Decimal(p.lat.toFixed(6)),
        longitude: new Prisma.Decimal(p.lng.toFixed(6)),
        accuracyMeters: p.accuracyMeters != null ? Math.round(p.accuracyMeters) : null,
        speedKph: p.speedKph != null ? Math.round(p.speedKph) : null,
        heading: p.heading != null ? Math.round(p.heading) : null,
        recordedById: userId,
        recordedAt: now,
      },
    })
  }
  const eta = await tripEta(tripId, p, trip.status)
  const payload = { tripId, lat: p.lat, lng: p.lng, accuracyMeters: p.accuracyMeters ?? null, speedKph: p.speedKph ?? null, heading: p.heading ?? null, recordedAt: now.toISOString(), status: trip.status, eta }
  broadcastLocation(trip.companyId, payload)
  return { stored: Boolean(store && moved), ...payload }
}

/** Recent path and latest position for a trip, for the first paint of a live map. */
export async function tripTrack(userId: string, roles: string[], tripId: string) {
  if (!(await canWatchTrip(userId, roles, tripId))) throw forbidden("You can't follow this trip")
  const trip = await prisma.trip.findUniqueOrThrow({ where: { id: tripId }, select: { status: true } })
  const points = await prisma.trackingEvent.findMany({
    where: { tripId, type: "LOCATION" },
    orderBy: { recordedAt: "desc" },
    take: 300,
    select: { latitude: true, longitude: true, accuracyMeters: true, speedKph: true, heading: true, recordedAt: true },
  })
  const path = points.reverse().map((e) => ({ lat: Number(e.latitude), lng: Number(e.longitude), accuracyMeters: e.accuracyMeters, speedKph: e.speedKph, heading: e.heading, recordedAt: e.recordedAt }))
  const latest = path.at(-1) ?? null
  const eta = latest && TRACKABLE.includes(trip.status) ? await tripEta(tripId, latest, trip.status) : null
  return { status: trip.status, live: TRACKABLE.includes(trip.status), latest, path, eta }
}

/** Last known position of every active trip of the manager's company — the fleet map. */
export async function fleetPositions(companyId: string) {
  const trips = await prisma.trip.findMany({
    where: { companyId, status: { in: TRACKABLE } },
    select: {
      id: true,
      status: true,
      vehicle: { select: { registrationNumber: true } },
      driver: { select: { user: { select: { fullName: true } } } },
      booking: { select: { id: true, reference: true, dropoffLocation: { select: { city: true, latitude: true, longitude: true } }, pickupLocation: { select: { city: true, latitude: true, longitude: true } } } },
      events: { where: { type: "LOCATION" }, orderBy: { recordedAt: "desc" }, take: 1, select: { latitude: true, longitude: true, recordedAt: true, speedKph: true } },
    },
  })
  return trips.map(({ events, ...t }) => ({
    ...t,
    latest: events[0] ? { lat: Number(events[0].latitude), lng: Number(events[0].longitude), recordedAt: events[0].recordedAt, speedKph: events[0].speedKph } : null,
  }))
}
