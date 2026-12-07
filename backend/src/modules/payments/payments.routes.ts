import { Router } from "express"
import { rateLimit } from "express-rate-limit"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requirePermission } from "../../middleware/authorize.ts"
import { logger } from "../../lib/logger.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import * as finance from "./finance.service.ts"
import * as payments from "./payments.service.ts"

export const paymentsRouter = Router()
const id = z.string().uuid()
const phone = z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use international format, e.g. +250788123456")

/**
 * MTN MoMo callback (public — MTN calls it). The body is only used to find the payment;
 * the status is then fetched from MTN, so a forged callback can't mark anything paid.
 */
const callbackLimiter = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false })
paymentsRouter.all("/callbacks/mtn", callbackLimiter, async (req, res) => {
  const referenceId = req.get("x-reference-id") ?? (typeof req.body?.referenceId === "string" ? req.body.referenceId : undefined)
  const externalId = typeof req.body?.externalId === "string" ? req.body.externalId : undefined
  try {
    await payments.handleMomoCallback(referenceId, externalId)
  } catch (err) {
    logger.warn({ err }, "MTN callback handling failed (the poller will retry)")
  }
  res.status(200).json({ received: true })
})

paymentsRouter.use(authenticate)

// ── Customer ──
paymentsRouter.get("/options", requirePermission("bookings:create"), async (req, res) => {
  const { bookingId } = z.object({ bookingId: id }).parse(req.query)
  res.json(await payments.paymentOptions(requireAuthContext(req).userId, bookingId))
})

paymentsRouter.post("/", requirePermission("bookings:create"), async (req, res) => {
  const body = z
    .object({ bookingId: id, method: z.enum(["MTN_MOMO", "AIRTEL_MONEY", "BANK_TRANSFER", "TEST"]), phone: phone.optional() })
    .refine((b) => b.method === "BANK_TRANSFER" || b.method === "TEST" || !!b.phone, { message: "Enter the mobile money number to charge", path: ["phone"] })
    .parse(req.body)
  res.status(201).json(await payments.startPayment(requireAuthContext(req).userId, body.bookingId, body, clientMeta(req).ipAddress))
})

paymentsRouter.post("/:id/cancel", requirePermission("bookings:create"), async (req, res) => {
  await payments.cancelPendingBankTransfer(requireAuthContext(req).userId, id.parse(req.params.id))
  res.status(204).end()
})

// ── Transporters & suppliers ──
paymentsRouter.get("/earnings", requirePermission("earnings:view"), async (req, res) => {
  res.json(await finance.myEarnings(requireAuthContext(req).userId))
})

// ── Payment detail / receipt (payer, finance, admins). ?refresh=1 re-checks with the provider. ──
paymentsRouter.get("/:id", async (req, res) => {
  const { userId, roles } = requireAuthContext(req)
  const refresh = req.query.refresh === "1"
  res.json({ payment: await payments.getPayment(userId, roles, id.parse(req.params.id), refresh) })
})

// ── Finance (admin) ──
export const financeRouter = Router()
financeRouter.use(authenticate, requirePermission("admin:finance"))

financeRouter.get("/summary", async (_req, res) => {
  res.json(await finance.financeSummary())
})

financeRouter.get("/payments", async (req, res) => {
  const q = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) }).parse(req.query)
  res.json(await finance.recentPayments(q.page, q.pageSize))
})

financeRouter.post("/payments/:id/confirm-bank", async (req, res) => {
  const body = z
    .object({
      bankReference: z.string().trim().min(3, "Enter the bank transaction reference").max(80),
      amountReceived: z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(/^\d{1,15}(\.\d{1,2})?$/)),
      note: z.string().trim().max(300).optional(),
    })
    .parse(req.body)
  await finance.confirmBankTransfer(requireAuthContext(req).userId, id.parse(req.params.id), body, clientMeta(req).ipAddress)
  res.status(204).end()
})

financeRouter.post("/payments/:id/reject-bank", async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(5, "Explain why (the customer sees this)").max(300) }).parse(req.body)
  await finance.rejectBankTransfer(requireAuthContext(req).userId, id.parse(req.params.id), reason, clientMeta(req).ipAddress)
  res.status(204).end()
})

financeRouter.post("/payments/:id/refund", async (req, res) => {
  const body = z.object({ method: z.enum(["MTN_MOMO", "AIRTEL_MONEY", "BANK_TRANSFER"]), externalReference: z.string().trim().min(3).max(80) }).parse(req.body)
  await finance.recordRefund(requireAuthContext(req).userId, id.parse(req.params.id), body, clientMeta(req).ipAddress)
  res.status(204).end()
})

financeRouter.post("/payouts", async (req, res) => {
  const body = z
    .object({
      companyId: id,
      amount: z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(/^\d{1,15}(\.\d{1,2})?$/, "Enter an amount")),
      method: z.enum(["MTN_MOMO", "AIRTEL_MONEY", "BANK_TRANSFER"]),
      externalReference: z.string().trim().min(3, "Enter the transfer reference").max(80),
    })
    .parse(req.body)
  res.status(201).json({ payout: await finance.recordPayout(requireAuthContext(req).userId, body, clientMeta(req).ipAddress) })
})
