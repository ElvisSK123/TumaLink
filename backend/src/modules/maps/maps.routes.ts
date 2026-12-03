import { Router } from "express"
import { ipKeyGenerator, rateLimit } from "express-rate-limit"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { notFound } from "../../lib/errors.ts"
import { requireAuthContext } from "../../lib/request.ts"
import { prisma } from "../../lib/prisma.ts"
import { drivingRoute, mapsProvider, reversePlace, searchPlaces } from "./maps.service.ts"

export const mapsRouter = Router()

/** Lets the web app know whether map features are on (no token is ever returned). */
mapsRouter.get("/status", (_req, res) => {
  res.json({ enabled: mapsProvider() !== null, provider: mapsProvider()?.name ?? null })
})

mapsRouter.use(authenticate)
// Every lookup costs provider quota, so each signed-in user gets a modest budget.
mapsRouter.use(
  rateLimit({
    windowMs: 60_000,
    limit: 60,
    keyGenerator: (req) => req.auth?.userId ?? ipKeyGenerator(req.ip ?? "0.0.0.0"),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many map lookups. Please wait a moment." } }),
  }),
)

const lat = z.coerce.number().min(-90).max(90)
const lng = z.coerce.number().min(-180).max(180)

mapsRouter.get("/search", async (req, res) => {
  const q = z
    .object({
      q: z.string().trim().min(2).max(120),
      countries: z.string().regex(/^[A-Za-z]{2}(,[A-Za-z]{2})*$/).optional(),
      lat: lat.optional(),
      lng: lng.optional(),
    })
    .parse(req.query)
  const active = await prisma.country.findMany({ select: { code: true } })
  const allowed = new Set(active.map((c) => c.code))
  const countries = (q.countries ?? "RW").toUpperCase().split(",").filter((c) => allowed.has(c))
  const items = await searchPlaces(q.q, countries.length ? countries : ["RW"], q.lat !== undefined && q.lng !== undefined ? { lat: q.lat, lng: q.lng } : undefined)
  res.json({ items })
})

mapsRouter.get("/reverse", async (req, res) => {
  const p = z.object({ lat, lng }).parse(req.query)
  const place = await reversePlace(p)
  if (!place) throw notFound("Address")
  res.json({ place })
})

mapsRouter.get("/route", async (req, res) => {
  requireAuthContext(req)
  const q = z.object({ fromLat: lat, fromLng: lng, toLat: lat, toLng: lng }).parse(req.query)
  const route = await drivingRoute({ lat: q.fromLat, lng: q.fromLng }, { lat: q.toLat, lng: q.toLng })
  if (!route) throw notFound("Driving route")
  res.json({ route })
})
