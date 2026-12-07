import { useRef, useState } from "react"
import { CircleAlert, CircleCheck, Eye, FileText, Image as ImageIcon, Loader2, Trash2, Upload } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/auth/auth-provider"
import { errorMessage } from "@/lib/api/errors"
import { formatDate } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DatePicker } from "@/components/shared/date-picker"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Pill } from "@/components/shared/status-badge"
import { cn } from "@/lib/utils"
import { docTypeLabel, openDocument, useDeleteDocument, useDocuments, useUploadDocument, type DocTargetKind, type DocType, type DocumentItem } from "./documents-api"

const MAX_MB = 10
const statusPill = { PENDING: <Pill tone="warning">Waiting for review</Pill>, APPROVED: <Pill tone="success">Accepted</Pill>, REJECTED: <Pill tone="danger">Not accepted</Pill> }
const expiringTypes: DocType[] = ["VEHICLE_INSURANCE", "TRANSPORT_AUTHORIZATION", "DRIVING_LICENCE", "NATIONAL_ID"]

/** Lists papers on a record with view/delete, a checklist of what's expected, and an uploader. */
export function DocumentsPanel({
  kind,
  id,
  types,
  required = [],
  canUpload = true,
  imagesOnly = false,
  emptyText = "No documents yet.",
}: {
  kind: DocTargetKind
  id: string
  types: DocType[]
  required?: readonly DocType[]
  canUpload?: boolean
  imagesOnly?: boolean
  emptyText?: string
}) {
  const { user } = useAuth()
  const list = useDocuments(kind, id)
  const uploadDoc = useUploadDocument(kind, id)
  const remove = useDeleteDocument(kind, id)
  const fileInput = useRef<HTMLInputElement>(null)
  const [type, setType] = useState<DocType>(required.find((t) => !(list.data ?? []).some((d) => d.type === t)) ?? types[0])
  const [file, setFile] = useState<File | null>(null)
  const [expiresAt, setExpiresAt] = useState("")
  const [error, setError] = useState<string | null>(null)
  const docs = list.data ?? []
  const accept = imagesOnly ? "image/jpeg,image/png,image/webp" : "application/pdf,image/jpeg,image/png,image/webp"

  const submit = async () => {
    setError(null)
    if (!file) return setError("Choose a file")
    if (file.size > MAX_MB * 1024 * 1024) return setError(`The file is larger than ${MAX_MB} MB`)
    try {
      await uploadDoc.mutateAsync({ file, type, expiresAt: expiringTypes.includes(type) && expiresAt ? expiresAt : undefined })
      toast.success(`${docTypeLabel[type]} uploaded`)
      setFile(null)
      setExpiresAt("")
      if (fileInput.current) fileInput.current.value = ""
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const view = async (d: DocumentItem) => {
    try {
      await openDocument(d.id)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div className="space-y-4">
      {required.length > 0 && (
        <ul className="grid gap-1 text-sm" aria-label="Required documents">
          {required.map((t) => {
            const have = docs.filter((d) => d.type === t && d.status !== "REJECTED")
            return (
              <li key={t} className="flex items-center gap-2">
                {have.length ? <CircleCheck className="size-4 text-success" /> : <CircleAlert className="size-4 text-warning" />}
                <span className={cn(!have.length && "font-medium")}>{docTypeLabel[t]}</span>
                <span className="text-xs text-muted-foreground">{have.length ? "uploaded" : "needed for verification"}</span>
              </li>
            )
          })}
        </ul>
      )}

      {list.isPending ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : docs.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              {d.mimeType === "application/pdf" ? <FileText className="size-4 text-muted-foreground" /> : <ImageIcon className="size-4 text-muted-foreground" />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{docTypeLabel[d.type]}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {d.fileName} · {Math.max(1, Math.round(d.sizeBytes / 1024))} KB · {formatDate(d.createdAt)}
                  {d.expiresAt && ` · expires ${formatDate(d.expiresAt)}`}
                </p>
                {d.status === "REJECTED" && d.reviewNote && <p className="text-xs text-destructive">{d.reviewNote}</p>}
              </div>
              {kind !== "booking" && kind !== "trip" && d.type !== "VEHICLE_PHOTO" && statusPill[d.status]}
              <Button variant="ghost" size="icon-sm" aria-label={`View ${docTypeLabel[d.type]}`} onClick={() => view(d)}>
                <Eye />
              </Button>
              {d.uploadedBy.id === user?.id && (d.status !== "APPROVED" || kind === "booking" || kind === "trip") && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete ${d.fileName}`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(d.id, { onSuccess: () => toast.success("Deleted"), onError: (e) => toast.error(errorMessage(e)) })}
                >
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canUpload && (
        <div className="grid gap-3 rounded-lg border border-dashed p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {types.length > 1 && (
              <div className="grid gap-1.5">
                <Label htmlFor={`doc-type-${kind}-${id}`}>Document</Label>
                <Select value={type} onValueChange={(v) => setType(v as DocType)}>
                  <SelectTrigger id={`doc-type-${kind}-${id}`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {types.map((t) => (
                      <SelectItem key={t} value={t}>
                        {docTypeLabel[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor={`doc-file-${kind}-${id}`}>{imagesOnly ? "Photo" : "File"}</Label>
              <Input
                ref={fileInput}
                id={`doc-file-${kind}-${id}`}
                type="file"
                accept={accept}
                {...(imagesOnly ? { capture: "environment" as const } : {})}
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null)
                  setError(null)
                }}
                aria-describedby={`doc-help-${kind}-${id}`}
              />
            </div>
            {expiringTypes.includes(type) && (
              <div className="grid gap-1.5">
                <Label htmlFor={`doc-exp-${kind}-${id}`}>Expiry date (optional)</Label>
                <DatePicker id={`doc-exp-${kind}-${id}`} value={expiresAt} onChange={setExpiresAt} min="today" yearsAhead={10} clearable placeholder="No expiry date" />
              </div>
            )}
          </div>
          <p id={`doc-help-${kind}-${id}`} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>
            {error ?? `${imagesOnly ? "JPEG, PNG or WebP" : "PDF, JPEG, PNG or WebP"}, up to ${MAX_MB} MB. A clear photo of the paper is fine.`}
          </p>
          <Button className="justify-self-start" size="sm" onClick={submit} disabled={!file || uploadDoc.isPending}>
            {uploadDoc.isPending ? <Loader2 className="animate-spin" /> : <Upload />}
            Upload
          </Button>
        </div>
      )}
    </div>
  )
}
