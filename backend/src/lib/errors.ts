export type ErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_FAILED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL"

const statusFor: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL: 500,
}

/** Expected, user-facing error. Anything else is treated as a 500 and its message is hidden. */
export class AppError extends Error {
  readonly status: number
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.status = statusFor[code]
  }
}

export const notFound = (what: string) => new AppError("NOT_FOUND", `${what} not found`)
export const forbidden = (message = "You don't have permission to do this") => new AppError("FORBIDDEN", message)
export const conflict = (message: string) => new AppError("CONFLICT", message)
export const badRequest = (message: string, details?: unknown) => new AppError("BAD_REQUEST", message, details)
