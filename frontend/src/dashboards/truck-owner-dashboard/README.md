# Truck owner dashboard

**URL:** `/owner` · **Role:** `TRUCK_OWNER` (plus `DRIVER` when the owner also drives) · **API:** `/dashboards/transport`, `/vehicles`, `/drivers`, `/companies`

| File | Screen |
|---|---|
| `overview-page.tsx` | Earnings, trucks, drivers, trips in progress, expiring papers |
| `my-trucks-page.tsx` | Register and edit trucks, availability, assign a driver (or yourself) |
| `drivers-page.tsx` | Drivers who drive your trucks |
| `business-details-page.tsx` | Verification status and contact details |
| `requests-page.tsx` | Open booking requests matching your verified vehicles; send quotations |
| `quotations-page.tsx` | Quotations you've sent and their outcome; withdraw |
| `dispatch-page.tsx` | Assign vehicle + driver to won jobs; follow trips |
| `booking-detail-page.tsx` | A booking as you see it (customer contacts appear once you win) |
| `earnings-page.tsx` | Earnings from completed jobs, payouts received, balance owed |
| `routes.tsx` | URL, sidebar menu and access rule |

Owners who registered with a licence can switch to the driver app from the account menu.

Next rounds: earnings and payouts (with payments), live tracking, return-load suggestions.
