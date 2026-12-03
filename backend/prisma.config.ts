import { existsSync } from "node:fs"
import { defineConfig } from "prisma/config"

// Load backend/.env when present (CI and hosting set real environment variables instead).
if (existsSync(".env")) process.loadEnvFile(".env")

// The schema, migrations and seed live in the top-level database/ folder.
export default defineConfig({
  schema: "../database/schema.prisma",
  migrations: {
    path: "../database/migrations",
    seed: "tsx ../database/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
})
