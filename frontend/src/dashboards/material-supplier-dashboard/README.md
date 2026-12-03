# Construction material supplier dashboard

**URL:** `/supplier` · **Role:** `SUPPLIER_ADMIN` · **API:** `/dashboards/supplier`, `/supplier/materials`, `/companies`

| File | Screen |
|---|---|
| `overview-page.tsx` | Revenue, new and delivered orders, price list size, recent orders |
| `price-list-page.tsx` | Add, edit, remove materials (sand, gravel, stones, murram, fill soil) with unit price, minimum order and stock |
| `business-profile-page.tsx` | Verification status and contact details |
| `order-detail-page.tsx` | One material order: quantity, price snapshot, delivery address, trip progress |
| `base.ts` | The dashboard's URL |
| `earnings-page.tsx` | Material sales from completed orders, payouts, balance owed |
| `routes.tsx` | URL, sidebar menu and access rule |

Next rounds: payments for material, delivered-quantity reconciliation.
