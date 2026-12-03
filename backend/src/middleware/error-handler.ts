import type { NextFunction, Request, Response } from "express"
import { MulterError } from "multer"
import { ZodError } from "zod"
import { Prisma } from "../generated/prisma/client.ts"
import { AppError } from "../lib/errors.ts"
import { logger } from "../lib/logger.ts"

export function notFoundHandler(req: Request, _res: Response, next: NextFunction) {
  next(new AppError("NOT_FOUND", `No route for ${req.method} ${req.path}`))
}

// Express identifies error handlers by their 4 arguments.
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: "VALIDATION_FAILED",
        message: "Some fields are invalid",
        details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
    })
  }
  if (err instanceof MulterError) {
    const message = err.code === "LIMIT_FILE_SIZE" ? "The file is larger than 10 MB" : err.code === "LIMIT_UNEXPECTED_FILE" || err.code === "LIMIT_FILE_COUNT" ? "Upload one file at a time" : "The upload couldn't be read"
    return res.status(400).json({ error: { code: "BAD_REQUEST", message } })
  }
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } })
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      const target = (err.meta?.target as string[] | string | undefined) ?? "field"
      return res.status(409).json({
        error: { code: "CONFLICT", message: "A record with these details already exists", details: { fields: target } },
      })
    }
    if (err.code === "P2025") return res.status(404).json({ error: { code: "NOT_FOUND", message: "Record not found" } })
  }
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ error: { code: "BAD_REQUEST", message: "Malformed JSON body" } })
  }
  logger.error({ err, method: req.method, path: req.path }, "unhandled error")
  res.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong on our side" } })
}
