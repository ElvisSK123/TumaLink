import { existsSync } from "node:fs"
import { defineConfig } from "vitest/config"

if (existsSync(".env")) process.loadEnvFile(".env")
const testDb = process.env.TEST_DATABASE_URL || ""

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    // Integration tests share one database, so files run one at a time.
    fileParallelism: false,
    env: {
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      // Never point tests at the development database.
      DATABASE_URL: testDb || "postgresql://unused:unused@localhost:1/unused",
      JWT_ACCESS_SECRET: "test-secret-that-is-at-least-32-characters-long",
      // Tests never send real email or SMS, even if keys are in .env. Tests that need a sender use fakes.
      EMAIL_PROVIDER: "none",
      SMS_PROVIDER: "none",
    },
  },
})
