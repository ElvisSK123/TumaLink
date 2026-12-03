# Backend (TumaLink API)

Node.js + TypeScript + Express REST API at `http://localhost:4000/api/v1`, docs at `/api/docs`.

```
src/
  config/        environment variables (validated)
  lib/           database client, logger, money, errors
  middleware/    sign-in check, permissions, rate limits, error handling
  modules/       one folder per business module:
    auth/  users/  companies/  vehicles/  drivers/  materials/
    reference/  notifications/  dashboards/  admin/  rbac/  audit/
  docs/          OpenAPI (Swagger) description
  app.ts         Express app      server.ts   starts the server
scripts/         create-admin.ts (founder account)
test/            HTTP integration tests (need TEST_DATABASE_URL)
```

The database schema, migrations and seed are in [`../database`](../database). Settings go in `backend/.env` (template: `.env.example`).
