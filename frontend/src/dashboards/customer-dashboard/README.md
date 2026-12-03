# Customer dashboard

**URL:** `/customer` · **Role:** `CUSTOMER` · **API:** `GET /api/v1/dashboards/customer`

| File | Screen |
|---|---|
| `overview-page.tsx` | Bookings waiting for quotes, in progress and delivered; total paid; booking list |
| `new-booking-page.tsx` | Request Freight, Materials (from a supplier offer or own material) or Moving |
| `bookings-page.tsx` | All bookings with search, status and service filters |
| `booking-detail-page.tsx` | Compare and accept quotations, follow the trip, confirm delivery, cancel |
| `base.ts` | The dashboard's URL |
| `receipt-page.tsx` | Printable receipt for a confirmed payment |
| `routes.tsx` | URL, sidebar menu and access rule for this dashboard |

Next rounds: online payment, live map tracking, reviews and disputes.
