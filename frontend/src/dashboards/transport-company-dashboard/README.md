# Transport company dashboard

**URL:** `/company` · **Role:** `TRANSPORT_COMPANY_ADMIN` · **API:** `/dashboards/transport`, `/vehicles`, `/drivers`, `/companies`

| File | Screen |
|---|---|
| `overview-page.tsx` | Earnings, fleet, drivers, trips in progress, papers expiring within 30 days |
| `vehicles-page.tsx` | Register and edit vehicles, set availability, assign drivers |
| `drivers-page.tsx` | Add drivers by email, remove them, see verification and status |
| `company-profile-page.tsx` | Registration details, verification status, contact details |
| `requests-page.tsx` | Open booking requests matching your verified vehicles; send quotations |
| `quotations-page.tsx` | Quotations you've sent and their outcome; withdraw |
| `dispatch-page.tsx` | Assign vehicle + driver to won jobs; follow trips |
| `booking-detail-page.tsx` | A booking as you see it (customer contacts appear once you win) |
| `earnings-page.tsx` | Earnings from completed jobs, payouts received, balance owed |
| `routes.tsx` | URL, sidebar menu and access rule |

The fleet tables and forms live in `src/features/fleet` because the truck owner dashboard uses them too.

Next rounds: earnings and payouts (with payments), live tracking, return-load suggestions.
