import { Camera } from "lucide-react"
import { toast } from "sonner"
import { errorMessage } from "@/lib/api/errors"
import type { BookingDetail } from "@/types/domain"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { DocumentsPanel } from "./documents-panel"
import { docTypeLabel, openDocument, useDocumentImage, type DocType } from "./documents-api"

function Thumb({ doc }: { doc: BookingDetail["documents"][number] }) {
  const img = useDocumentImage(doc.mimeType.startsWith("image/") ? doc.id : null)
  return (
    <button
      type="button"
      className="group relative aspect-square overflow-hidden rounded-md border bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      onClick={() => openDocument(doc.id).catch((e) => toast.error(errorMessage(e)))}
      aria-label={`Open ${docTypeLabel[doc.type as DocType]} ${doc.fileName}`}
    >
      {img.data ? <img src={img.data} alt="" className="size-full object-cover transition-transform group-hover:scale-105" /> : <Skeleton className="size-full" />}
      <span className="absolute inset-x-0 bottom-0 bg-black/55 px-1.5 py-0.5 text-[11px] text-white">{docTypeLabel[doc.type as DocType]}</span>
    </button>
  )
}

/** Item photos from the customer and delivery photos from the driver. */
export function BookingPhotos({ booking }: { booking: BookingDetail }) {
  const canAdd = booking.viewer.isCustomer && ["PENDING", "AWAITING_QUOTES", "QUOTED", "CONFIRMED", "DRIVER_ASSIGNED"].includes(booking.status)
  const docs = booking.documents ?? []
  if (!docs.length && !canAdd) return null
  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Camera className="size-4" /> Photos
        </CardTitle>
        <CardDescription>{canAdd ? "Photos of the items help transporters choose the right truck and quote accurately." : "Item photos and delivery proof"}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {docs.length > 0 && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {docs.map((d) => (
              <Thumb key={d.id} doc={d} />
            ))}
          </div>
        )}
        {canAdd && <DocumentsPanel kind="booking" id={booking.id} types={["ITEM_PHOTO"]} imagesOnly emptyText="" />}
      </CardContent>
    </Card>
  )
}
