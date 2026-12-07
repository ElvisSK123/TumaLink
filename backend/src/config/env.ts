import { z } from "zod"

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required — see backend/.env.example"),
  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:5180")
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  /** "mapbox" today; "google" can be added behind the same interface. Empty = maps switched off. */
  MAPS_PROVIDER: z.enum(["mapbox", "none"]).default("none"),
  /** Server-side Mapbox token (geocoding + directions). Never sent to the browser. */
  MAPBOX_ACCESS_TOKEN: z.string().optional(),
  /** Public URL of this API, used for payment-provider callbacks (must be reachable from the internet). */
  PUBLIC_API_URL: z.string().url().optional(),

  // MTN MoMo Collections. Sandbox: momodeveloper.mtn.com. Production: your MTN Rwanda MoMo API credentials.
  MTN_MOMO_ENVIRONMENT: z.string().default("sandbox"), // "sandbox" or the production target, e.g. "mtnrwanda"
  MTN_MOMO_BASE_URL: z.string().url().default("https://sandbox.momodeveloper.mtn.com"),
  MTN_MOMO_SUBSCRIPTION_KEY: z.string().optional(),
  MTN_MOMO_API_USER: z.string().optional(),
  MTN_MOMO_API_KEY: z.string().optional(),
  /** The MTN sandbox only accepts EUR; production uses RWF. */
  MTN_MOMO_CURRENCY: z.string().length(3).optional(),

  // Airtel Money Collections (off until Airtel approves the business account).
  AIRTEL_BASE_URL: z.string().url().default("https://openapiuat.airtel.africa"),
  AIRTEL_CLIENT_ID: z.string().optional(),
  AIRTEL_CLIENT_SECRET: z.string().optional(),
  AIRTEL_COUNTRY: z.string().length(2).default("RW"),
  AIRTEL_CURRENCY: z.string().length(3).default("RWF"),

  // Bank transfer details shown to customers. Bank transfers are confirmed by finance against the statement.
  BANK_NAME: z.string().optional(),
  BANK_ACCOUNT_NAME: z.string().optional(),
  BANK_ACCOUNT_NUMBER: z.string().optional(),
  BANK_SWIFT: z.string().optional(),
  /** Demo switch: offers a "Test payment" that marks a booking paid without moving money. Turn off before real launch. */
  PAYMENTS_TEST_MODE: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  // File storage for documents and photos. "local" (development) writes under LOCAL_STORAGE_DIR;
  // "s3" works with Cloudflare R2 or Amazon S3.
  STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  LOCAL_STORAGE_DIR: z.string().default("uploads"),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_ENDPOINT: z.string().url().optional(), // R2: https://<account-id>.r2.cloudflarestorage.com
  STORAGE_REGION: z.string().default("auto"),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
  // Email and SMS notifications. Leave the provider unset ("none") and those channels stay off:
  // messages are recorded as skipped, never reported as sent.
  /** Web app address used for links in emails. */
  PUBLIC_WEB_URL: z.string().url().default("http://localhost:5180"),
  EMAIL_PROVIDER: z.enum(["resend", "none"]).default("none"),
  RESEND_API_KEY: z.string().optional(),
  /** e.g. "TumaLink <notifications@yourdomain.rw>" — the domain must be verified in Resend. */
  EMAIL_FROM: z.string().optional(),
  SMS_PROVIDER: z.enum(["africastalking", "none"]).default("none"),
  AT_BASE_URL: z.string().url().default("https://api.africastalking.com"), // sandbox: https://api.sandbox.africastalking.com
  AT_USERNAME: z.string().optional(), // "sandbox" for the sandbox
  AT_API_KEY: z.string().optional(),
  /** Registered alphanumeric sender ID, e.g. TUMALINK. Optional; without it the shared short code is used. */
  AT_SENDER_ID: z.string().optional(),
  /** Built web app (frontend/dist) to serve from this server, so one service hosts the site and the API. */
  WEB_DIST_DIR: z.string().optional(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
})

export type Env = z.infer<typeof schema>

function load(): Env {
  // An empty line like `PUBLIC_API_URL=` in .env means "not set", not an empty value.
  const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v.trim() !== ""))
  // On Render the site and API share one public address; use it unless set explicitly.
  const hosted = raw.RENDER_EXTERNAL_URL
  if (hosted) {
    raw.PUBLIC_WEB_URL ??= hosted
    raw.PUBLIC_API_URL ??= hosted
    raw.CORS_ORIGINS ??= hosted
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n")
    throw new Error(`Invalid environment configuration:\n${issues}`)
  }
  return parsed.data
}

export const env = load()
export const isProduction = env.NODE_ENV === "production"
