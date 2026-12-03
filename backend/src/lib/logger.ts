import { pino } from "pino"
import { env, isProduction } from "../config/env.ts"

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: ["req.headers.authorization", "req.headers.cookie", "res.headers['set-cookie']", "*.password", "*.passwordHash"],
    censor: "[redacted]",
  },
  ...(isProduction || env.NODE_ENV === "test"
    ? {}
    : { transport: { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss", singleLine: true } } }),
})
