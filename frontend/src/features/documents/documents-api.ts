import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api, fetchFileUrl } from "@/lib/api/client"

export type DocTargetKind = "company" | "vehicle" | "driver" | "booking" | "trip"
export type DocType =
  | "NATIONAL_ID"
  | "DRIVING_LICENCE"
  | "COMPANY_REGISTRATION"
  | "TAX_CERTIFICATE"
  | "VEHICLE_REGISTRATION"
  | "VEHICLE_INSURANCE"
  | "TRANSPORT_AUTHORIZATION"
  | "VEHICLE_PHOTO"
  | "ITEM_PHOTO"
  | "DELIVERY_PHOTO"
  | "PROOF_OF_DELIVERY"
  | "OTHER"

export interface DocumentItem {
  id: string
  type: DocType
  status: "PENDING" | "APPROVED" | "REJECTED"
  fileName: string
  mimeType: string
  sizeBytes: number
  expiresAt: string | null
  reviewNote: string | null
  reviewedAt: string | null
  createdAt: string
  uploadedBy: { id: string; fullName: string }
}

export const docTypeLabel: Record<DocType, string> = {
  NATIONAL_ID: "National ID",
  DRIVING_LICENCE: "Driving licence",
  COMPANY_REGISTRATION: "Company registration (RDB)",
  TAX_CERTIFICATE: "Tax certificate",
  VEHICLE_REGISTRATION: "Vehicle registration (carte jaune)",
  VEHICLE_INSURANCE: "Insurance certificate",
  TRANSPORT_AUTHORIZATION: "Transport authorization",
  VEHICLE_PHOTO: "Vehicle photo",
  ITEM_PHOTO: "Photo of items",
  DELIVERY_PHOTO: "Delivery photo",
  PROOF_OF_DELIVERY: "Signed delivery note",
  OTHER: "Other document",
}

export const docKeys = { list: (kind: DocTargetKind, id: string) => ["documents", kind, id] as const }

export const useDocuments = (kind: DocTargetKind, id: string | null) =>
  useQuery({ queryKey: docKeys.list(kind, id ?? ""), queryFn: () => api<{ items: DocumentItem[] }>("/documents", { query: { kind, id: id! } }).then((r) => r.items), enabled: !!id })

export function useUploadDocument(kind: DocTargetKind, id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ file, type, expiresAt }: { file: File; type: DocType; expiresAt?: string }) => {
      const form = new FormData()
      form.append("targetKind", kind)
      form.append("targetId", id)
      form.append("type", type)
      if (expiresAt) form.append("expiresAt", expiresAt)
      form.append("file", file)
      return api<{ document: DocumentItem }>("/documents", { method: "POST", body: form })
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: docKeys.list(kind, id) })
      void qc.invalidateQueries({ queryKey: ["bookings"] })
      void qc.invalidateQueries({ queryKey: ["admin", "verifications"] })
    },
  })
}

export function useDeleteDocument(kind: DocTargetKind, id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (docId: string) => api(`/documents/${docId}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: docKeys.list(kind, id) })
      void qc.invalidateQueries({ queryKey: ["bookings"] })
    },
  })
}

/** Opens a protected document in a new tab (fetched with the user's sign-in). */
export async function openDocument(docId: string) {
  // Open the tab first (inside the click) so pop-up blockers allow it, then point it at the file.
  const tab = window.open("", "_blank")
  try {
    const url = await fetchFileUrl(`/documents/${docId}/file`)
    if (tab) tab.location.href = url
    else window.location.assign(url)
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (err) {
    tab?.close()
    throw err
  }
}

/** Temporary browser URL for showing a protected image inline. */
export const useDocumentImage = (docId: string | null) =>
  useQuery({ queryKey: ["document-image", docId], queryFn: () => fetchFileUrl(`/documents/${docId}/file`), enabled: !!docId, staleTime: Infinity, gcTime: 5 * 60_000 })
