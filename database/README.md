# Database

PostgreSQL, managed with Prisma. The backend reads this folder through `backend/prisma.config.ts`.

| File | What it is |
|---|---|
| `schema.prisma` | Every table, relationship, index and enum: users, roles, companies, vehicles, drivers, bookings, quotations, trips, tracking, payments, ledger, documents, notifications, reviews, disputes, audit log |
| `seed.ts` | Reference data only: currencies, countries (Rwanda active), vehicle types, services, materials, roles and permissions, launch commission rates. Safe to run repeatedly |
| `migrations/` | Created by the first `db:migrate`. Commit it, since every database change is a migration |

Commands (run from the repo root):

```
npm run db:migrate -w @tumalink/api -- --name <change>   # create + apply a migration
npm run db:seed -w @tumalink/api                          # load reference data
npm run db:studio -w @tumalink/api                        # browse data
```

Money is `Decimal(18,2)` with a currency code next to it; timestamps are UTC.
