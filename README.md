# TumaLink

Transport and logistics platform for Rwanda and East Africa: **Freight**, **Materials** and **Moving** on one system.
See [ARCHITECTURE.md](ARCHITECTURE.md) for the design, database relationships and integration plan.

```
frontend/   React + Vite + Tailwind v4 + shadcn/ui web app
            frontend/src/dashboards/ has one folder per role: customer, transport company,
            truck owner, driver app, material supplier, admin/founder
backend/    Node.js + Express REST API
database/   PostgreSQL schema (Prisma), migrations and reference-data seed
postman/    Postman collection for every API module
```

## First-time setup (Windows, local PostgreSQL)

1. **Install dependencies** (from the repo root):
   ```
   npm install
   ```
2. **Create the database.** Open *SQL Shell (psql)* or pgAdmin as the `postgres` user and run, choosing your own password:
   ```sql
   CREATE USER tumalink WITH PASSWORD 'choose-a-password';
   CREATE DATABASE tumalink OWNER tumalink;
   CREATE DATABASE tumalink_test OWNER tumalink;  -- optional, for integration tests
   ```
3. **Configure the API.** `backend/.env` already has a freshly generated `JWT_ACCESS_SECRET`. Put your password into `DATABASE_URL` (and `TEST_DATABASE_URL` if you created the test database):
   ```
   DATABASE_URL=postgresql://tumalink:choose-a-password@localhost:5432/tumalink?schema=public
   ```
4. **Create the tables and reference data:**
   ```
   npm run db:migrate -w @tumalink/api -- --name init
   npm run db:seed -w @tumalink/api
   ```
5. **Create the founder / administrator account** (asks for name, email and password in the terminal):
   ```
   npm run create-admin -w @tumalink/api
   ```
6. **Run both apps** (two terminals):
   ```
   npm run dev:api     # http://localhost:4000 · docs at /api/docs
   npm run dev:web     # http://localhost:5180
   ```

## Maps (Mapbox)

Address search, pinned addresses, route distance and driving time, ETAs and map display use Mapbox. Without tokens the app still works: addresses are typed, and no distance or ETA is shown (never estimated).

1. Create a free account at mapbox.com → **Tokens**.
2. **Server token** for address search and routes: create a token with the default public scopes and no URL restriction. Put it in `backend/.env`:
   ```
   MAPS_PROVIDER=mapbox
   MAPBOX_ACCESS_TOKEN=pk.…
   ```
3. **Browser token** for showing maps: create a second public token and add **URL restrictions** (`http://localhost:5180` now, your real domain later). Put it in `frontend/.env`:
   ```
   VITE_MAPBOX_TOKEN=pk.…
   ```
4. Restart `npm run dev:api` and `npm run dev:web`.

> **No payment method on Mapbox yet?** Mapbox only allows URL-restricted tokens after a card is added. For development you can use the **Default public token** in both files. Before going live, add a payment method, create a separate URL-restricted browser token, and rotate the default token.

> **Address search coverage:** Mapbox geocoding finds streets, neighbourhoods, sectors and districts well, but not individual shops or landmarks (e.g. a market). Users can pick the area and type the exact building in the address field.

Live tracking uses Socket.IO on the same API server; drivers share location from the driver app (browser GPS; it needs HTTPS in production).

## Payments

Customers pay **after accepting a quotation and before dispatch**; transporters can dispatch only paid bookings. A payment counts as paid **only** when MTN confirms it (status checked with MTN — callbacks are never trusted on their own) or when finance confirms a bank transfer against the bank statement. On delivery confirmation the money is split: commission → platform revenue, the rest → owed to the transporter (and supplier for materials). Finance records payouts and refunds after sending the money (automatic MoMo payouts come later).

**MTN MoMo (sandbox, free, no real money)**
1. Sign up at **https://momodeveloper.mtn.com**, open **Products → Collections → Subscribe**.
2. In **Profile → Subscriptions**, copy the Collections **Primary key** into `backend/.env`:
   ```
   MTN_MOMO_SUBSCRIPTION_KEY=...
   ```
3. Run `npm run momo:sandbox -w @tumalink/api`. It creates the sandbox API user and key and saves them. Restart the API.
4. The sandbox only accepts EUR (`MTN_MOMO_CURRENCY=EUR`); any phone number is approved automatically. The payment screen shows **Test mode**.

**MTN MoMo (production)** — get Collections credentials from MTN Rwanda (MoMo API for business), set `MTN_MOMO_ENVIRONMENT` to the target MTN gives you (e.g. `mtnrwanda`), `MTN_MOMO_BASE_URL=https://proxy.momoapi.mtn.com`, the API user/key, remove `MTN_MOMO_CURRENCY`, and set `PUBLIC_API_URL` so MTN can send callbacks.

**Bank transfer** — fill `BANK_NAME`, `BANK_ACCOUNT_NAME`, `BANK_ACCOUNT_NUMBER` (and `BANK_SWIFT`) in `backend/.env`. Customers get the details and a payment reference; finance confirms in **Admin → Finance** after seeing the transfer on the statement.

**Airtel Money** — implemented to Airtel's Open API but untested; it stays off until `AIRTEL_CLIENT_ID`/`AIRTEL_CLIENT_SECRET` from Airtel's developer portal are set.

## Documents and photos

Companies, vehicles and drivers upload their papers (RDB registration, carte jaune, insurance, transport authorization, licence, ID); customers add item photos; drivers add delivery photos. Admins open and accept/reject each paper in **Admin → Verification**, where missing required papers are flagged.

* Only PDF, JPEG, PNG and WebP up to 10 MB, checked by the file's actual content (not its name).
* Files are never public: they're served through the API after a permission check (or, with R2/S3, via 5-minute links).
* **Development:** `STORAGE_PROVIDER=local` keeps files in `backend/uploads` (git-ignored).
* **Production (Cloudflare R2):** create a private bucket and an R2 API token, then set in `backend/.env`:
  ```
  STORAGE_PROVIDER=s3
  STORAGE_BUCKET=tumalink-documents
  STORAGE_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
  STORAGE_REGION=auto
  STORAGE_ACCESS_KEY_ID=…
  STORAGE_SECRET_ACCESS_KEY=…
  ```
  (Amazon S3 works the same: leave `STORAGE_ENDPOINT` empty and set the bucket's region.) The R2/S3 path isn't tested yet; local storage is.

## Email and SMS notifications

Every notification appears in the app (bell icon). Important ones are also sent by email and, for things that need attention soon (quotes, payments, driver assigned, deliveries, payouts), by SMS. Users switch email and SMS on or off in **Account settings**, where they also see their recent messages and whether each was sent.

* Messages are written to an outbox in the same database transaction as the action, and a background worker in the API sends them, retrying up to 5 times (after 1, 5, 15 and 60 minutes). If the action is rolled back, nothing is sent.
* While a channel isn't set up, its messages are recorded as **Not sent**. Nothing pretends to have been delivered.
* **Email (Resend):** create an account at resend.com, verify your domain, create an API key, then set in `backend/.env`:
  ```
  EMAIL_PROVIDER=resend
  RESEND_API_KEY=re_…
  EMAIL_FROM=TumaLink <notifications@your-domain.rw>
  ```
* **SMS (Africa's Talking):** for the sandbox, use `SMS_PROVIDER=africastalking`, `AT_BASE_URL=https://api.sandbox.africastalking.com`, `AT_USERNAME=sandbox` and the sandbox API key, and watch messages in their simulator. For live SMS in Rwanda, use your live username and API key with `AT_BASE_URL=https://api.africastalking.com`, and optionally a registered sender ID in `AT_SENDER_ID`.
* Restart the API after changing these. The startup log shows `notification channels` with which ones are on. Tests never send real messages.

## Hosting (Render)

`render.yaml` sets up TumaLink on Render as one web service (the API also serves the website from `frontend/dist`) plus a Postgres database, in Frankfurt.

1. Sign in at render.com with GitHub and allow access to this repository.
2. New → Blueprint → pick this repository → enter the two Mapbox tokens when asked → Apply.
3. Each start applies new migrations and the reference data, then starts the server. Pushing to `main` redeploys.
4. Create the founder account from your own computer (the free plan has no shell): copy the database's **External Database URL** from Render, then in `backend` run `$env:DATABASE_URL="<that URL>"; npx tsx scripts/create-admin.ts` in PowerShell and answer the prompts.

Know before relying on it:

- **Free plan:** the site sleeps after 15 minutes idle (the first visit then takes about a minute) and the free database is deleted after 30 days. Upgrade both for real use.
- **Uploaded files** are stored on the service's own disk, which is wiped on every deploy and restart. Set `STORAGE_PROVIDER=s3` with Cloudflare R2 or S3 before customers upload documents.
- **Test payments are on** (`PAYMENTS_TEST_MODE=true`). Set it to `false` in the service's Environment settings before real customers pay.
- Restrict the public Mapbox token to the site's address in your Mapbox account.

## What works today

| Experience | URL | Features |
|---|---|---|
| Landing page | `/` | Public page: services, how a booking works, partner sign-up links (`/register?as=TRUCK_OWNER` etc. preselects the account type). Signed-in visitors get an "Open dashboard" button |
| Sign up / sign in | `/register`, `/sign-in` | Customer, transport company, truck owner and supplier accounts, validated forms, secure sessions, show/hide password |
| Set password | `/set-password` | Drivers don't sign up themselves: their company adds them under **Drivers** and sends them a one-time link (7 days) to choose a password |
| Account settings | `/account` | Name and phone; email and SMS notification switches with recent messages and their delivery status |
| Customer | `/customer` | Request Freight, Materials or Moving with map search and route preview; compare and accept quotations; pay by MoMo or bank; receipts; follow the truck live; confirm delivery; cancel (refund if paid) |
| Transport company | `/company` | Booking requests and quotations, dispatch of paid jobs, live fleet map, earnings and payouts, fleet, drivers, company profile |
| Truck owner | `/owner` | Same work and fleet tools, owner-focused overview, can drive own truck |
| Driver | `/driver` | Availability, assigned trips with step-by-step progress, live location sharing, one-tap navigation, licence |
| Material supplier | `/supplier` | Incoming material orders, price list, earnings and payouts, business profile |
| Administrator | `/admin` | Live analytics, all bookings, finance (bank confirmations, refunds, payouts), verification queue, users, audit log |

All figures come from the database. A new installation shows empty states until real activity exists.

## Tests

```
npm test
```
Unit tests always run. HTTP integration tests run when `TEST_DATABASE_URL` is set and that database has been migrated and seeded:
```
set DATABASE_URL=<your TEST_DATABASE_URL> && npm run db:deploy -w @tumalink/api && npm run db:seed -w @tumalink/api
```

## Not built yet (next rounds)

Live tests of MTN MoMo, Airtel Money, R2/S3, Resend and Africa's Talking (need accounts and keys), push notifications, Redis + BullMQ jobs, Docker, CI/CD and Playwright tests. Their configuration keys are listed in `backend/.env.example`.
