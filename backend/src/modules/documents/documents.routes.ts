import { Router } from "express"
import multer from "multer"
import { z } from "zod"
import { authenticate } from "../../middleware/authenticate.ts"
import { requirePermission } from "../../middleware/authorize.ts"
import { badRequest } from "../../lib/errors.ts"
import { clientMeta, requireAuthContext } from "../../lib/request.ts"
import { MAX_UPLOAD_BYTES } from "./file-check.ts"
import * as documents from "./documents.service.ts"

/** Files are held in memory (max 10 MB, one per request) and checked before anything is stored. */
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 10 } })

const target = z.object({ kind: z.enum(["company", "vehicle", "driver", "booking", "trip"]), id: z.string().uuid() })
const docType = z.enum([
  "NATIONAL_ID", "DRIVING_LICENCE", "COMPANY_REGISTRATION", "TAX_CERTIFICATE", "VEHICLE_REGISTRATION", "VEHICLE_INSURANCE",
  "TRANSPORT_AUTHORIZATION", "VEHICLE_PHOTO", "ITEM_PHOTO", "DELIVERY_PHOTO", "PROOF_OF_DELIVERY", "OTHER",
])

export const documentsRouter = Router()
documentsRouter.use(authenticate)

documentsRouter.get("/requirements", (_req, res) => {
  res.json({ allowed: documents.ALLOWED_TYPES, required: documents.REQUIRED_TYPES, maxBytes: MAX_UPLOAD_BYTES })
})

documentsRouter.post("/", upload.single("file"), async (req, res) => {
  if (!req.file) throw badRequest("Choose a file to upload")
  const fields = z
    .object({ targetKind: target.shape.kind, targetId: target.shape.id, type: docType, expiresAt: z.coerce.date().optional() })
    .parse(req.body)
  const doc = await documents.uploadDocument(
    requireAuthContext(req).userId,
    { kind: fields.targetKind, id: fields.targetId },
    { type: fields.type, expiresAt: fields.expiresAt, file: req.file },
    clientMeta(req).ipAddress,
  )
  res.status(201).json({ document: doc })
})

documentsRouter.get("/", async (req, res) => {
  const t = target.parse(req.query)
  const { userId, roles } = requireAuthContext(req)
  res.json({ items: await documents.listDocuments(userId, roles, t) })
})

documentsRouter.get("/:id/file", async (req, res) => {
  const { userId, roles } = requireAuthContext(req)
  const { doc, file } = await documents.openDocument(userId, roles, z.string().uuid().parse(req.params.id))
  if ("url" in file) return res.redirect(302, file.url)
  res.setHeader("Content-Type", doc.mimeType)
  res.setHeader("Content-Disposition", `inline; filename="${doc.fileName.replace(/[^\w.\- ()]/g, "_")}"`)
  res.setHeader("Cache-Control", "private, no-store")
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'")
  file.stream.on("error", () => res.destroy())
  file.stream.pipe(res)
})

documentsRouter.delete("/:id", async (req, res) => {
  await documents.deleteDocument(requireAuthContext(req).userId, z.string().uuid().parse(req.params.id), clientMeta(req).ipAddress)
  res.status(204).end()
})

documentsRouter.post("/:id/review", requirePermission("admin:verify"), async (req, res) => {
  const body = z
    .object({ decision: z.enum(["APPROVED", "REJECTED"]), note: z.string().trim().max(300).nullable().optional() })
    .refine((b) => b.decision === "APPROVED" || (b.note && b.note.length >= 5), { message: "Say what's wrong (at least 5 characters)", path: ["note"] })
    .parse(req.body)
  await documents.reviewDocument(requireAuthContext(req).userId, z.string().uuid().parse(req.params.id), body.decision, body.note ?? null, clientMeta(req).ipAddress)
  res.status(204).end()
})
