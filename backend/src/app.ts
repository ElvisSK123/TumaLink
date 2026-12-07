import path from "node:path"
import cookieParser from "cookie-parser"
import cors from "cors"
import express from "express"
import helmet from "helmet"
import { pinoHttp } from "pino-http"
import swaggerUi from "swagger-ui-express"
import { env } from "./config/env.ts"
import { openApiDocument } from "./docs/openapi.ts"
import { logger } from "./lib/logger.ts"
import { prisma } from "./lib/prisma.ts"
import { errorHandler, notFoundHandler } from "./middleware/error-handler.ts"
import { apiLimiter } from "./middleware/rate-limit.ts"
import { adminRouter } from "./modules/admin/admin.routes.ts"
import { authRouter } from "./modules/auth/auth.routes.ts"
import { bookingsRouter, materialOffersRouter } from "./modules/bookings/bookings.routes.ts"
import { quotationsRouter } from "./modules/quotations/quotations.routes.ts"
import { tripsRouter } from "./modules/trips/trips.routes.ts"
import { mapsRouter } from "./modules/maps/maps.routes.ts"
import { financeRouter, paymentsRouter } from "./modules/payments/payments.routes.ts"
import { documentsRouter } from "./modules/documents/documents.routes.ts"
import { companiesRouter } from "./modules/companies/companies.routes.ts"
import { dashboardsRouter } from "./modules/dashboards/dashboards.routes.ts"
import { driversRouter } from "./modules/drivers/drivers.routes.ts"
import { supplierMaterialsRouter } from "./modules/materials/materials.routes.ts"
import { notificationsRouter } from "./modules/notifications/notifications.routes.ts"
import { referenceRouter } from "./modules/reference/reference.routes.ts"
import { usersRouter } from "./modules/users/users.routes.ts"
import { vehiclesRouter } from "./modules/vehicles/vehicles.routes.ts"

export function createApp() {
  const app = express()
  app.disable("x-powered-by")
  if (env.TRUST_PROXY) app.set("trust proxy", env.TRUST_PROXY)

  // The web app runs on the same origin; maps load tiles and run workers from Mapbox, and files open as blob: URLs.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "connect-src": ["'self'", "https://api.mapbox.com", "https://*.tiles.mapbox.com", "https://events.mapbox.com"],
          "img-src": ["'self'", "data:", "blob:", "https://api.mapbox.com"],
          "worker-src": ["'self'", "blob:"],
          "child-src": ["'self'", "blob:"],
          "frame-src": ["'self'", "blob:"],
        },
      },
    }),
  )
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }))
  app.use(express.json({ limit: "100kb" }))
  app.use(cookieParser())
  if (env.NODE_ENV !== "test") {
    app.use(
      pinoHttp({
        logger,
        autoLogging: { ignore: (req) => req.url === "/health" },
        // One concise line per request; headers (cookies, tokens) are never logged.
        serializers: {
          req: (req: { method: string; url: string }) => ({ method: req.method, url: req.url }),
          res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
        },
      }),
    )
  }

  app.get("/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`
      res.json({ status: "ok", database: "ok" })
    } catch {
      res.status(503).json({ status: "degraded", database: "unreachable" })
    }
  })

  // Swagger UI needs inline scripts/styles, so it gets a relaxed CSP on this path only.
  app.use("/api/docs", helmet({ contentSecurityPolicy: false }), swaggerUi.serve, swaggerUi.setup(openApiDocument, { customSiteTitle: "TumaLink API" }))
  app.get("/api/openapi.json", (_req, res) => res.json(openApiDocument))

  const v1 = express.Router()
  v1.use(apiLimiter)
  v1.use("/auth", authRouter)
  v1.use("/reference", referenceRouter)
  v1.use("/users", usersRouter)
  v1.use("/companies", companiesRouter)
  v1.use("/vehicles", vehiclesRouter)
  v1.use("/drivers", driversRouter)
  v1.use("/supplier/materials", supplierMaterialsRouter)
  v1.use("/bookings", bookingsRouter)
  v1.use("/material-offers", materialOffersRouter)
  v1.use("/quotations", quotationsRouter)
  v1.use("/trips", tripsRouter)
  v1.use("/maps", mapsRouter)
  v1.use("/payments", paymentsRouter)
  v1.use("/admin/finance", financeRouter)
  v1.use("/documents", documentsRouter)
  v1.use("/notifications", notificationsRouter)
  v1.use("/dashboards", dashboardsRouter)
  v1.use("/admin", adminRouter)
  app.use("/api/v1", v1)

  if (env.WEB_DIST_DIR) {
    const dist = path.resolve(env.WEB_DIST_DIR)
    // Hashed build files never change, so browsers can keep them; index.html is always re-checked.
    app.use("/assets", express.static(path.join(dist, "assets"), { immutable: true, maxAge: "1y" }))
    app.use(express.static(dist, { index: false }))
    app.get(/^\/(?!api\/|health$).*/, (_req, res) => res.sendFile(path.join(dist, "index.html"), { headers: { "Cache-Control": "no-cache" } }))
  }

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}
