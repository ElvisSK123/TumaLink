# TumaLink architecture

TumaLink starts in Rwanda (RWF) and is built to expand across East Africa. It runs three divisions on one platform: **Freight**, **Materials** and **Moving**.

## 1. Shape of the system

A **modular monolith**: one Express API and one React web app, in a single npm-workspaces repository: `frontend/`, `backend/` and `database/` at the top level.

```
TumaLink/
├─ frontend/               React + Vite + Tailwind v4 + shadcn/ui (the web app)
│  └─ src/
│     ├─ dashboards/       one folder per role (see §4)
│     │  ├─ customer-dashboard/
│     │  ├─ transport-company-dashboard/
│     │  ├─ truck-owner-dashboard/
│     │  ├─ driver-app/
│     │  ├─ material-supplier-dashboard/
│     │  └─ admin-founder-dashboard/
│     ├─ features/         screens shared by several dashboards (fleet, company profile)
│     ├─ lib/api/          typed API client, token refresh, query hooks
│     ├─ auth/             session provider, route guards
│     ├─ components/       shared UI (shadcn ui/, layout/, shared/)
│     └─ pages/            sign in, register, account settings
├─ backend/                Node.js + TypeScript + Express REST API (+ Socket.IO later)
│  ├─ scripts/             one-off operational scripts (create founder admin)
│  ├─ test/                HTTP integration tests
│  └─ src/
│     ├─ config/           environment parsing (Zod)
│     ├─ lib/              database client, logger, money, errors, pagination
│     ├─ middleware/       auth, RBAC, error handler, rate limits
│     ├─ modules/          one folder per business module (see §3)
│     ├─ docs/             OpenAPI document served at /api/docs
│     ├─ app.ts            Express app (testable, no listen)
│     └─ server.ts         HTTP server bootstrap
├─ database/               PostgreSQL schema (Prisma), migrations, reference-data seed
├─ postman/                Postman collection for every API module
└─ ARCHITECTURE.md
```

Each backend module owns its `*.routes.ts`, `*.controller.ts`, `*.service.ts`, `*.schemas.ts` (Zod) and, where queries are non-trivial, `*.repository.ts`. Modules talk to each other only through service functions. Never through another module's tables. That way any module can later be split into its own service without a rewrite.

## 2. How the web app talks to the API

* REST over JSON under `/api/v1`. The web dev server proxies `/api` to the API, so there are no CORS issues locally. In production, the API's CORS allow-list names the web origin.
* **Access token**: a short-lived JWT (15 min), kept in memory only (never in localStorage) and sent as `Authorization: Bearer`.
* **Refresh token**: a random 256-bit value in an `httpOnly`, `Secure`, `SameSite=Strict` cookie scoped to `/api/v1/auth`. The database stores only its SHA-256 hash. Tokens **rotate** on every refresh. Reusing an old token revokes the whole token family, which detects theft.
* TanStack Query caches server state. When a request gets a 401, the client refreshes once and retries.
* Errors always have the shape `{ error: { code, message, details? } }`.
* Socket.IO (live tracking) runs on the API server at `/socket.io`, authenticated with the same access token. Rooms: `trip:{id}` (customer, operator, supplier, driver, admin — checked on join) and `company:{id}` (fleet managers). Drivers send `location:update`; viewers receive `trip:location` and `trip:status`. Positions are stored at most every 10 s per trip and only while a trip is under way.

## 3. Backend modules

| Module | Responsibility | Status |
|---|---|---|
| auth | register (customer, transport company, truck owner, supplier), login, refresh, logout, current session, one-time set-password links for accounts created by someone else | **done** |
| users | profile, admin user management, account status | **this round** |
| companies | transport companies, truck owners, suppliers; membership; verification | **this round** |
| vehicles | registration, categories, availability, verification, driver assignment | **this round** |
| drivers | added by their transport company or truck owner (no self sign-up), licence data, availability, verification | **done** |
| materials | material catalog and supplier price lists | **this round** |
| dashboards | per-role summaries computed from the database | **this round** |
| admin | verification queue, platform analytics, audit log | **this round** |
| bookings, quotations, dispatch | booking life-cycle, multiple quotes per booking, assignment | **done** |
| freight / materials / moving | division-specific booking rules and pricing | **done** (booking forms and rules) |
| maps, tracking | Mapbox behind a MapsProvider interface (search, reverse, routes, ETA); Socket.IO live location with per-trip permissions | **done** |
| payments | provider interface (MTN MoMo Collections, Airtel Money off until approved), bank transfer with finance confirmation, ledger, commission split on completion, payouts and refunds recorded by finance | **done** (automatic payouts later) |
| notifications | in-app; email (Resend) and SMS (Africa's Talking) behind `EmailProvider`/`SmsProvider`, transactional outbox (`NotificationDelivery`) sent by an in-process worker with retries; per-user email/SMS switches; push later | **done** (live sending untested) |
| documents | uploads checked by content, StorageProvider (local disk / R2 / S3), per-record permissions, admin review in verification | **done** (R2/S3 untested) |
| reviews, disputes, reports | ratings, dispute handling, exports | later |

## 4. Role experiences (web)

`frontend/src/dashboards/` has one folder per experience. Each has its own navigation, pages and routes, and shares the layout shell and components:

| Folder | Who | Role key |
|---|---|---|
| `customer-dashboard/` | individuals and businesses booking transport | `CUSTOMER` |
| `transport-company-dashboard/` | companies with several vehicles and drivers | `TRANSPORT_COMPANY_ADMIN` |
| `truck-owner-dashboard/` | independent owner-operators (one or a few trucks, often drives) | `TRUCK_OWNER` |
| `driver-app/` | drivers working for a company or owner | `DRIVER` |
| `material-supplier-dashboard/` | construction material suppliers | `SUPPLIER_ADMIN` |
| `admin-founder-dashboard/` | founder / platform administrators and analysts | `PLATFORM_ADMIN` |

After sign-in, the user lands on the dashboard for their role. Each route checks its permission on the client for UX only. **Every API endpoint enforces RBAC on the server.**

## 5. Roles and permissions (RBAC)

* `Role`, `Permission` and `RolePermission` are stored in the database and seeded from `prisma/seed.ts`.
* A `UserRole` row gives a user a role, optionally **scoped to a company**. For example, someone can be `TRANSPORT_COMPANY_ADMIN` of company A and a `CUSTOMER` at the same time.
* The access token carries the role keys. Permissions are resolved on the server from the database and cached per request.
* Middleware: `requireAuth` → `requirePermission('vehicles:manage')` → the service also checks ownership (a company admin may only touch their own company's vehicles).

## 6. Database (PostgreSQL + Prisma)

Design rules: normalized tables, foreign keys everywhere, `@@unique` for natural keys, indexes on every foreign key and on common filters, `Decimal(18,2)` for money, and a `currencyCode` next to every amount. Floats are never used for money. All timestamps are stored in UTC. Each country carries its own IANA time zone and default currency. Users have a `locale` for language.

Main relationships:

```
Country 1─* Company, Location, CommissionRule          Currency 1─* Country
User *─* Role (UserRole, optional companyId scope)     Role *─* Permission
User 1─* RefreshToken, Notification, AuditLog
Company 1─* CompanyMember *─1 User
Company 1─* Vehicle *─1 VehicleCategory                Vehicle 0..1─1 Driver (assigned)
Company 1─* Driver 1─1 User
Company(SUPPLIER) 1─* SupplierMaterial *─1 Material
Booking *─1 User(customer), *─1 Service(division), *─1 Location(pickup), *─1 Location(dropoff)
Booking 1─* Quotation *─1 Company                      Booking 0..1─1 Quotation(accepted)
Booking 1─0..1 Trip *─1 Vehicle, *─1 Driver            Trip 1─* TrackingEvent
Booking 1─* Payment 1─* LedgerEntry                    Booking 1─* Review, Dispute
Document → (user | company | vehicle | driver | booking | trip)
```

Bookings, quotations, trips, payments and ledger tables are in the schema now, so the dashboards can report from them. Their write APIs arrive in later rounds.

## 7. Real data policy

* Dashboards only show what is in the database. A new installation shows **empty states**, not invented numbers.
* The seed inserts **reference data only**: countries, currencies, divisions and services, vehicle categories, materials, roles and permissions, and default commission rules. Commission rates are clearly marked defaults, editable by an admin later.
* The founder account is created with `npm run create-admin -w @tumalink/api`, which prompts for email and password in your terminal. No credentials live in the code.

## 8. Integrations that need accounts or keys

| Integration | Needed for | Config (in `backend/.env`) | Until configured |
|---|---|---|---|
| PostgreSQL | everything | `DATABASE_URL` | API refuses to start |
| Redis | BullMQ jobs, caching, rate-limit store | `REDIS_URL` | jobs disabled; rate limits use memory |
| Google Maps **or** Mapbox | geocoding, routes, distance, ETA | `MAPS_PROVIDER`, `GOOGLE_MAPS_API_KEY` / `MAPBOX_TOKEN` | addresses entered as text, no distance/ETA |
| MTN MoMo | collections & disbursements | `MTN_MOMO_*` (subscription key, API user, API key, environment) | payment methods shown as "not available" |
| Airtel Money | collections & disbursements | `AIRTEL_*` (client id/secret, environment) | same |
| Bank payments | transfers | depends on chosen bank/aggregator | same |
| Cloudflare R2 / AWS S3 | documents, photos, proof of delivery | `STORAGE_*` (bucket, endpoint, keys) | uploads disabled |
| Email (Resend) | notifications | `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`, `PUBLIC_WEB_URL` | in-app only; email copies recorded as "not sent" |
| SMS (Africa's Talking) | notifications (OTP later) | `SMS_PROVIDER`, `AT_BASE_URL`, `AT_USERNAME`, `AT_API_KEY`, `AT_SENDER_ID` | in-app only; SMS copies recorded as "not sent" |
| Sentry | error monitoring | `SENTRY_DSN` | errors only in logs |

Each integration sits behind an interface (`MapsProvider`, `PaymentProvider`, `StorageProvider`, `NotificationChannel`). The rule from the brief applies: **a payment is only "succeeded" after the provider confirms it** (callback or status query). Never on the client's say-so.

## 9. Security baseline

Helmet, a strict CORS allow-list, rate limits (tighter on auth routes), Argon2id password hashing, Zod validation on every body, query and params, a JSON body size limit, parameterized queries through Prisma only, audit-log rows for security-relevant and admin actions, secrets only from environment variables, `httpOnly` refresh cookies, generic login errors (no account enumeration), and the same lockout-friendly behaviour on every auth path.

## 10. Testing & tooling

* **Vitest** unit tests for business logic (money, commission, permissions, token rotation).
* **Vitest + Supertest** integration tests against a separate `TEST_DATABASE_URL`. They are skipped when it isn't set.
* **Playwright** end-to-end tests are added once the booking flow exists.
* **Swagger UI** at `/api/docs`. A **Postman** collection is in `postman/`.

## 11. Deployment (later round)

Docker images for the API, Docker Compose for local Postgres and Redis, GitHub Actions CI (typecheck → test → build), Vercel for the web app, Render/AWS for the API, Cloudflare in front, Sentry, structured JSON logs (pino).
