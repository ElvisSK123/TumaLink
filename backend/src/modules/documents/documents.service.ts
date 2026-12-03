import { randomUUID } from "node:crypto"
import type { DocumentType, Prisma } from "../../generated/prisma/client.ts"
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors.ts"
import { logger } from "../../lib/logger.ts"
import { prisma } from "../../lib/prisma.ts"
import { audit } from "../audit/audit.service.ts"
import { getBooking } from "../bookings/bookings.service.ts"
import { notify } from "../notifications/notifications.service.ts"
import { permissionsForRoles } from "../rbac/rbac.service.ts"
import { cleanFileName, sniffFileType } from "./file-check.ts"
import { getStorage } from "./storage/index.ts"

export type TargetKind = "company" | "vehicle" | "driver" | "booking" | "trip"
export interface Target {
  kind: TargetKind
  id: string
}

/** Which papers belong to which kind of record. */
export const ALLOWED_TYPES: Record<TargetKind, DocumentType[]> = {
  company: ["COMPANY_REGISTRATION", "TAX_CERTIFICATE", "OTHER"],
  vehicle: ["VEHICLE_REGISTRATION", "VEHICLE_INSURANCE", "TRANSPORT_AUTHORIZATION", "VEHICLE_PHOTO", "OTHER"],
  driver: ["DRIVING_LICENCE", "NATIONAL_ID", "OTHER"],
  booking: ["ITEM_PHOTO"],
  trip: ["DELIVERY_PHOTO", "PROOF_OF_DELIVERY"],
}

/** Papers TumaLink expects before verifying. Shown as a checklist; admins still make the decision. */
export const REQUIRED_TYPES = {
  company: { TRANSPORT_COMPANY: ["COMPANY_REGISTRATION"], OWNER_OPERATOR: [], MATERIAL_SUPPLIER: ["COMPANY_REGISTRATION"] },
  vehicle: ["VEHICLE_REGISTRATION", "VEHICLE_INSURANCE"],
  driver: ["DRIVING_LICENCE"],
} as const satisfies { company: Record<string, DocumentType[]>; vehicle: DocumentType[]; driver: DocumentType[] }

const MAX_PER_TARGET = 20
const targetField = { company: "companyId", vehicle: "vehicleId", driver: "driverId", booking: "bookingId", trip: "tripId" } as const

export const documentSelect = {
  id: true,
  type: true,
  status: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  expiresAt: true,
  reviewNote: true,
  reviewedAt: true,
  createdAt: true,
  uploadedBy: { select: { id: true, fullName: true } },
} as const

const managesCompany = async (userId: string, companyId: string | null | undefined) =>
  !!companyId && (await prisma.companyMember.count({ where: { userId, companyId, role: { in: ["OWNER", "MANAGER"] } } })) > 0
const memberOf = async (userId: string, companyId: string | null | undefined) => !!companyId && (await prisma.companyMember.count({ where: { userId, companyId } })) > 0

/** May this user add papers to the target? */
async function assertCanUpload(userId: string, target: Target, type: DocumentType) {
  if (!ALLOWED_TYPES[target.kind].includes(type)) throw badRequest("That kind of document doesn't belong here")
  switch (target.kind) {
    case "company":
      if (!(await managesCompany(userId, target.id))) throw forbidden("Only the company's owner or managers can add company papers")
      return
    case "vehicle": {
      const v = await prisma.vehicle.findUnique({ where: { id: target.id }, select: { companyId: true } })
      if (!v) throw notFound("Vehicle")
      if (!(await managesCompany(userId, v.companyId))) throw forbidden("Only the vehicle owner's managers can add its papers")
      return
    }
    case "driver": {
      const d = await prisma.driver.findUnique({ where: { id: target.id }, select: { userId: true, companyId: true } })
      if (!d) throw notFound("Driver")
      if (d.userId !== userId && !(await managesCompany(userId, d.companyId))) throw forbidden("Only the driver or their company can add these papers")
      return
    }
    case "booking": {
      const b = await prisma.booking.findUnique({ where: { id: target.id }, select: { customerId: true, status: true } })
      if (!b) throw notFound("Booking")
      if (b.customerId !== userId) throw forbidden("Only the customer can add photos of the items")
      if (!["PENDING", "AWAITING_QUOTES", "QUOTED", "CONFIRMED", "DRIVER_ASSIGNED"].includes(b.status)) throw conflict("Item photos can be added until the trip starts")
      return
    }
    case "trip": {
      const t = await prisma.trip.findUnique({ where: { id: target.id }, select: { status: true, driver: { select: { userId: true } } } })
      if (!t) throw notFound("Trip")
      if (t.driver.userId !== userId) throw forbidden("Only the trip's driver can add delivery photos")
      if (!["LOADING", "IN_TRANSIT", "DELIVERED"].includes(t.status)) throw conflict("Delivery photos can be added from loading until delivery")
      return
    }
  }
}

/** May this user see papers on the target? Admins who verify or manage bookings always can. */
export async function assertCanView(userId: string, roles: string[], target: Target) {
  const perms = await permissionsForRoles(roles)
  if (perms.has("admin:verify") || perms.has("admin:bookings")) return
  switch (target.kind) {
    case "company":
      if (await memberOf(userId, target.id)) return
      break
    case "vehicle": {
      const v = await prisma.vehicle.findUnique({ where: { id: target.id }, select: { companyId: true } })
      if (v && (await memberOf(userId, v.companyId))) return
      break
    }
    case "driver": {
      const d = await prisma.driver.findUnique({ where: { id: target.id }, select: { userId: true, companyId: true } })
      if (d && (d.userId === userId || (await memberOf(userId, d.companyId)))) return
      break
    }
    case "booking":
      // Same people who can open the booking: customer, quoting transporters, supplier, driver.
      await getBooking(userId, roles, target.id)
      return
    case "trip": {
      const t = await prisma.trip.findUnique({ where: { id: target.id }, select: { bookingId: true } })
      if (!t) throw notFound("Trip")
      await getBooking(userId, roles, t.bookingId)
      return
    }
  }
  throw forbidden("You can't see these documents")
}

function targetOf(doc: { companyId: string | null; vehicleId: string | null; driverId: string | null; bookingId: string | null; tripId: string | null }): Target {
  if (doc.vehicleId) return { kind: "vehicle", id: doc.vehicleId }
  if (doc.driverId) return { kind: "driver", id: doc.driverId }
  if (doc.tripId) return { kind: "trip", id: doc.tripId }
  if (doc.bookingId) return { kind: "booking", id: doc.bookingId }
  if (doc.companyId) return { kind: "company", id: doc.companyId }
  throw new Error("Document without an owner")
}

export async function uploadDocument(
  userId: string,
  target: Target,
  input: { type: DocumentType; expiresAt?: Date; file: { buffer: Buffer; originalname: string; size: number } },
  ip: string | null,
) {
  await assertCanUpload(userId, target, input.type)
  const kind = sniffFileType(input.file.buffer)
  if (!kind) throw badRequest("Upload a PDF, JPEG, PNG or WebP file")
  if (target.kind === "booking" || target.kind === "trip" || input.type === "VEHICLE_PHOTO") {
    if (kind.mime === "application/pdf") throw badRequest("Photos must be JPEG, PNG or WebP images")
  }
  const count = await prisma.document.count({ where: { [targetField[target.kind]]: target.id } as Prisma.DocumentWhereInput })
  if (count >= MAX_PER_TARGET) throw conflict(`At most ${MAX_PER_TARGET} files can be attached here. Delete one first.`)

  const now = new Date()
  const storageKey = `${target.kind}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.${kind.ext}`
  await getStorage().put(storageKey, input.file.buffer, kind.mime)
  try {
    const doc = await prisma.document.create({
      data: {
        type: input.type,
        // Photos taken during a trip don't need review; papers for verification do.
        status: target.kind === "booking" || target.kind === "trip" || input.type === "VEHICLE_PHOTO" ? "APPROVED" : "PENDING",
        storageKey,
        fileName: cleanFileName(input.file.originalname, kind.ext),
        mimeType: kind.mime,
        sizeBytes: input.file.size,
        expiresAt: input.expiresAt ?? null,
        uploadedById: userId,
        [targetField[target.kind]]: target.id,
      } as Prisma.DocumentUncheckedCreateInput,
      select: documentSelect,
    })
    await audit({ actorId: userId, action: "document.upload", entityType: "Document", entityId: doc.id, metadata: { target: target.kind, targetId: target.id, type: input.type }, ipAddress: ip })
    return doc
  } catch (err) {
    await getStorage().delete(storageKey).catch(() => undefined)
    throw err
  }
}

export async function listDocuments(userId: string, roles: string[], target: Target) {
  await assertCanView(userId, roles, target)
  return prisma.document.findMany({ where: { [targetField[target.kind]]: target.id } as Prisma.DocumentWhereInput, orderBy: { createdAt: "desc" }, select: documentSelect })
}

export async function openDocument(userId: string, roles: string[], id: string) {
  const doc = await prisma.document.findUnique({ where: { id } })
  if (!doc) throw notFound("Document")
  if (doc.uploadedById !== userId) await assertCanView(userId, roles, targetOf(doc))
  return { doc, file: await getStorage().get(doc.storageKey, doc.fileName, doc.mimeType) }
}

export async function deleteDocument(userId: string, id: string, ip: string | null) {
  const doc = await prisma.document.findUnique({ where: { id } })
  if (!doc) throw notFound("Document")
  if (doc.uploadedById !== userId) throw forbidden("Only the person who uploaded it can delete it")
  if (doc.status === "APPROVED" && !(doc.bookingId || doc.tripId)) throw conflict("Approved documents are kept for the verification record. Upload a newer one instead.")
  await prisma.document.delete({ where: { id } })
  await getStorage().delete(doc.storageKey).catch((err) => logger.warn({ err, id }, "couldn't remove stored file"))
  await audit({ actorId: userId, action: "document.delete", entityType: "Document", entityId: id, metadata: { type: doc.type, fileName: doc.fileName }, ipAddress: ip })
}

export async function reviewDocument(adminId: string, id: string, decision: "APPROVED" | "REJECTED", note: string | null, ip: string | null) {
  const doc = await prisma.document.findUnique({ where: { id }, select: { id: true, type: true, uploadedById: true, fileName: true } })
  if (!doc) throw notFound("Document")
  await prisma.$transaction(async (tx) => {
    await tx.document.update({ where: { id }, data: { status: decision, reviewNote: note, reviewedById: adminId, reviewedAt: new Date() } })
    if (decision === "REJECTED") {
      await notify({ userId: doc.uploadedById, type: "document.rejected", title: `Document not accepted: ${doc.fileName}`, body: note ?? "Please upload a clearer or valid copy." }, tx)
    }
    await audit({ actorId: adminId, action: "document.review", entityType: "Document", entityId: id, metadata: { decision, note }, ipAddress: ip }, tx)
  })
}
