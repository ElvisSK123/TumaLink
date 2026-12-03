import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ArrowRight, Loader2, MapPin, Navigation, Phone, Radio } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api/client"
import { errorMessage } from "@/lib/api/errors"
import { formatDateTime, unitLabel } from "@/lib/format"
import type { MaterialUnit, PlaceDetail, TripStatus } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { TripStatusBadge } from "@/components/shared/status-badge"
import { Switch } from "@/components/ui/switch"
import { useLocationSharing } from "@/features/tracking/use-location-sharing"
import { DocumentsPanel } from "@/features/documents/documents-panel"

export interface DriverTrip {
  id: string
  status: TripStatus
  nextStatus: TripStatus | null
  createdAt: string
  vehicle: { registrationNumber: string }
  booking: {
    id: string
    reference: string
    cargoDescription: string
    scheduledFor: string | null
    pickupLocation: PlaceDetail
    dropoffLocation: PlaceDetail
    pickupContactPhone: string | null
    dropoffContactPhone: string | null
    materialQuantity: string | null
    materialUnit: MaterialUnit | null
    customer: { fullName: string; phone: string | null }
    supplierCompany: { legalName: string; tradingName: string | null; phone: string } | null
  }
  events: { id: string; status: TripStatus | null; note: string | null; recordedAt: string }[]
}

const actionLabel: Partial<Record<TripStatus, string>> = {
  EN_ROUTE_TO_PICKUP: "Start: heading to pickup",
  LOADING: "Arrived: loading",
  IN_TRANSIT: "Loaded: on the way",
  DELIVERED: "Delivered",
}

/** Opens the phone's maps app with directions to the stop (pinned point if known, otherwise the address). */
function directionsUrl(place: PlaceDetail) {
  const destination = place.latitude && place.longitude ? `${place.latitude},${place.longitude}` : encodeURIComponent(`${place.addressLine}, ${place.city ?? ""}`)
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`
}

function Stop({ label, place, phone }: { label: string; place: PlaceDetail; phone: string | null }) {
  return (
    <div className="flex gap-3">
      <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
        <p className="font-medium">
          {place.addressLine}, {place.city}
          {place.countryCode !== "RW" && ` (${place.countryCode})`}
        </p>
        <span className="flex flex-wrap gap-x-4">
          {phone && (
            <a href={`tel:${phone}`} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
              <Phone className="size-3.5" /> Call {phone}
            </a>
          )}
          <a href={directionsUrl(place)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
            <Navigation className="size-3.5" /> Navigate
          </a>
        </span>
      </div>
    </div>
  )
}

/** The driver's current trip, with one large button for the next step (works well on a phone). */
export function TripCard({ trip }: { trip: DriverTrip }) {
  const qc = useQueryClient()
  const [quantity, setQuantity] = useState(trip.booking.materialQuantity ? String(Number(trip.booking.materialQuantity)) : "")
  const advance = useMutation({
    mutationFn: (status: TripStatus) =>
      api(`/trips/${trip.id}/progress`, { method: "POST", body: { status, ...(status === "DELIVERED" && trip.booking.materialQuantity && quantity ? { deliveredQuantity: quantity } : {}) } }),
    onSuccess: (_r, status) => {
      toast.success(status === "DELIVERED" ? "Delivery recorded. Well done!" : "Trip updated", { description: "The customer has been notified." })
      void qc.invalidateQueries({ queryKey: ["driver"] })
      void qc.invalidateQueries({ queryKey: ["dashboard", "driver"] })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const next = trip.nextStatus
  const b = trip.booking
  const trackable = trip.status === "EN_ROUTE_TO_PICKUP" || trip.status === "LOADING" || trip.status === "IN_TRANSIT"
  const sharing = useLocationSharing(trip.id, trackable)
  const sharingText = {
    off: trackable ? "Off. The customer can't see where you are." : "Switch on now; sharing starts when you head to pickup.",
    waiting: "Ready. Your position will be shared as soon as you head to pickup.",
    starting: "Getting your GPS position…",
    sharing: `Sharing your position${sharing.lastSentAt ? ` · last sent ${sharing.lastSentAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""}`,
    denied: "Location permission was refused. Allow location for this site in your browser settings.",
    unavailable: "This browser can't share location.",
    error: sharing.message ?? "Trying again…",
  }[sharing.state]

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="num font-semibold">{b.reference}</p>
        <TripStatusBadge status={trip.status} />
      </div>
      <p className="text-sm text-muted-foreground">
        {b.cargoDescription} · truck <span className="num">{trip.vehicle.registrationNumber}</span>
        {b.scheduledFor && ` · ${formatDateTime(b.scheduledFor)}`}
      </p>
      <div className="space-y-3">
        <Stop label={b.supplierCompany ? `Pickup at ${b.supplierCompany.tradingName ?? b.supplierCompany.legalName}` : "Pickup"} place={b.pickupLocation} phone={b.pickupContactPhone ?? b.supplierCompany?.phone ?? b.customer.phone} />
        <Stop label="Delivery" place={b.dropoffLocation} phone={b.dropoffContactPhone ?? b.customer.phone} />
      </div>
      {next && (
        <div className="flex items-start gap-3 rounded-md bg-muted/50 p-3">
          <Switch id={`share-${trip.id}`} checked={sharing.state !== "off" && sharing.state !== "denied" && sharing.state !== "unavailable"} onCheckedChange={sharing.toggle} />
          <div>
            <Label htmlFor={`share-${trip.id}`} className="flex items-center gap-1.5 font-medium">
              <Radio className="size-3.5" /> Share live location
            </Label>
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {sharingText}
            </p>
          </div>
        </div>
      )}
      {next === "DELIVERED" && b.materialQuantity && (
        <div className="grid gap-1.5 sm:max-w-56">
          <Label htmlFor={`qty-${trip.id}`}>Quantity delivered ({b.materialUnit ? unitLabel[b.materialUnit] : ""})</Label>
          <Input id={`qty-${trip.id}`} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </div>
      )}
      {(trip.status === "LOADING" || trip.status === "IN_TRANSIT") && (
        <details className="rounded-md border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Add delivery photos (optional)</summary>
          <div className="mt-3">
            <DocumentsPanel kind="trip" id={trip.id} types={["DELIVERY_PHOTO", "PROOF_OF_DELIVERY"]} imagesOnly emptyText="A photo of the unloaded goods or the signed delivery note protects you if there's a dispute." />
          </div>
        </details>
      )}
      {next && (
        <Button size="lg" className="h-12 w-full text-base sm:w-auto sm:px-6" disabled={advance.isPending} onClick={() => advance.mutate(next)}>
          {advance.isPending ? <Loader2 className="animate-spin" /> : <ArrowRight />}
          {actionLabel[next]}
        </Button>
      )}
    </div>
  )
}
