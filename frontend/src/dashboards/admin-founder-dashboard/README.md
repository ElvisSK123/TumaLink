# Administrator, founder and business analytics dashboard

**URL:** `/admin` · **Role:** `PLATFORM_ADMIN` (created with `npm run create-admin -w @tumalink/api`) · **API:** `/admin/*`

| File | Screen |
|---|---|
| `overview-page.tsx` | Revenue, transportation value, completed bookings, conversion and cancellation rates, users, operators, vehicles, popular routes and materials, latest sign-ups |
| `overview-charts.tsx` | Monthly revenue and bookings-by-division charts |
| `analytics-types.ts` | Shape of the analytics API response |
| `verifications-page.tsx` | Approve or reject businesses, vehicles and drivers (rejections need a reason; owners are notified) |
| `users-page.tsx` | Search accounts, filter by type, suspend or reactivate |
| `audit-log-page.tsx` | Every sign-in, registration and admin decision |
| `bookings-page.tsx` | Every booking with search and filters |
| `finance-page.tsx` | Money collected, platform revenue, bank transfers to confirm, refunds due, partner balances and payouts, all payments |
| `booking-detail-page.tsx` | All quotations, agreed price and platform commission |
| `base.ts` | The dashboard's URL |
| `verification-papers.tsx` | Papers on each record in the verification queue: open, accept, reject; missing ones flagged |
| `routes.tsx` | URL, sidebar menu and access rule |

All figures are calculated in the database (`backend/src/modules/admin/analytics.service.ts`).
