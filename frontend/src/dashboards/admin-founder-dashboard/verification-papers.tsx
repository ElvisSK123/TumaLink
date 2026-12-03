import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Check, CircleAlert, Eye, X } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api/client"
import { errorMessage } from "@/lib/api/errors"
import { formatDate } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Pill } from "@/components/shared/status-badge"
import { docTypeLabel, openDocument, type DocType, type DocumentItem } from "@/features/documents/documents-api"

/** Papers attached to a record in the verification queue: open, accept or reject each; flags missing required ones. */
export function VerificationPapers({ docs, required }: { docs: DocumentItem[]; required: readonly string[] }) {
  const qc = useQueryClient()
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [note, setNote] = useState("")
  const review = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "APPROVED" | "REJECTED" }) => api(`/documents/${id}/review`, { method: "POST", body: { decision, note: decision === "REJECTED" ? note : null } }),
    onSuccess: (_r, v) => {
      toast.success(v.decision === "APPROVED" ? "Document accepted" : "Document rejected. The uploader was told why.")
      setRejecting(null)
      setNote("")
      void qc.invalidateQueries({ queryKey: ["admin", "verifications"] })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const missing = required.filter((t) => !docs.some((d) => d.type === t && d.status !== "REJECTED"))

  return (
    <div className="space-y-1.5 text-xs">
      {missing.length > 0 && (
        <p className="flex items-center gap-1 font-medium text-warning">
          <CircleAlert className="size-3.5" /> Missing: {missing.map((t) => docTypeLabel[t as DocType]).join(", ")}
        </p>
      )}
      {docs.length === 0 && missing.length === 0 && <p className="text-muted-foreground">No papers uploaded</p>}
      {docs.map((d) => (
        <div key={d.id} className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="link" size="xs" className="h-auto px-0" onClick={() => openDocument(d.id).catch((e) => toast.error(errorMessage(e)))}>
              <Eye /> {docTypeLabel[d.type]}
            </Button>
            <span className="text-muted-foreground">
              {formatDate(d.createdAt)}
              {d.expiresAt && ` · expires ${formatDate(d.expiresAt)}`}
            </span>
            {d.status === "APPROVED" && <Pill tone="success">Accepted</Pill>}
            {d.status === "REJECTED" && <Pill tone="danger">Rejected</Pill>}
            {d.status === "PENDING" && (
              <>
                <Button variant="ghost" size="icon-xs" aria-label={`Accept ${docTypeLabel[d.type]}`} disabled={review.isPending} onClick={() => review.mutate({ id: d.id, decision: "APPROVED" })}>
                  <Check />
                </Button>
                <Button variant="ghost" size="icon-xs" aria-label={`Reject ${docTypeLabel[d.type]}`} onClick={() => setRejecting(rejecting === d.id ? null : d.id)}>
                  <X />
                </Button>
              </>
            )}
          </div>
          {rejecting === d.id && (
            <div className="flex gap-1">
              <Input className="h-7 text-xs" placeholder="What's wrong? (the uploader sees this)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Reason for rejecting" />
              <Button size="xs" variant="destructive" disabled={note.trim().length < 5 || review.isPending} onClick={() => review.mutate({ id: d.id, decision: "REJECTED" })}>
                Reject
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
