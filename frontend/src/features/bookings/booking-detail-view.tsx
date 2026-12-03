import { useState } from "react"
import { Link } from "react-router"
import { ArrowLeft, ArrowRight, CalendarClock, Check, CircleCheck, Globe2, Loader2, Package, Phone, Repeat, Truck, X } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api/client"
import { errorMessage } from "@/lib/api/errors"
import { divisionLabel, formatDate, formatDateTime, formatInt, formatKg, formatMoney, tripStatusLabel, unitLabel } from "@/lib/format"
import type { BookingDetail, QuotationView } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { DivisionDot } from "@/components/shared/division-dot"
import { EmptyState } from "@/components/shared/empty-state"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { BookingStatusBadge, Pill, TripStatusBadge } from "@/components/shared/status-badge"
import { cn } from "@/lib/utils"
import { useBooking, useBookingAction } from "./bookings-api"
import { TripLiveMap } from "@/features/tracking/trip-live-map"
import { PaymentCard } from "@/features/payments/payment-card"
import { BookingPhotos } from "@/features/documents/booking-photos"
import { formatDuration } from "@/lib/maps"

const CANCELLABLE = ["PENDING", "AWAITING_QUOTES", "QUOTED", "CONFIRMED"]

function Place({ label, place, phone }: { label: string; place: BookingDetail["pickupLocation"]; phone: string | null }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 font-medium">{place.city}</p>
      <p className="text-sm text-muted-foreground">
        {place.addressLine}
        {place.district && `, ${place.district}`}
        {place.countryCode !== "RW" && ` · ${place.countryCode}`}
      </p>
      {phone && (
        <a href={`tel:${phone}`} className="mt-1 inline-flex items-center gap-1 text-sm text-primary hover:underline">
          <Phone className="size-3.5" /> {phone}
        </a>
      )}
    </div>
  )
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{children}</dd>
    </div>
  )
}

const quoteTone = { PENDING: "info", ACCEPTED: "success", REJECTED: "neutral", WITHDRAWN: "neutral", EXPIRED: "neutral" } as const
const quoteLabel = { PENDING: "Waiting for decision", ACCEPTED: "Accepted", REJECTED: "Declined", WITHDRAWN: "Withdrawn", EXPIRED: "Expired" } as const

function QuotationCard({ q, booking, canDecide }: { q: QuotationView; booking: BookingDetail; canDecide: boolean }) {
  const accept = useBookingAction(() => api(`/bookings/${booking.id}/quotations/${q.id}/accept`, { method: "POST" }))
  const reject = useBookingAction(() => api(`/bookings/${booking.id}/quotations/${q.id}/reject`, { method: "POST" }))
  const [confirming, setConfirming] = useState(false)
  const name = q.company.tradingName ?? q.company.legalName

  return (
    <div className={cn("rounded-lg border p-4", q.status === "ACCEPTED" && "border-success/40 bg-success-soft/40")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{name}</p>
          <p className="text-xs text-muted-foreground">
            {q.company.type === "OWNER_OPERATOR" ? "Truck owner" : "Transport company"}
            {q.vehicle && ` · ${q.vehicle.category.name} ${q.vehicle.registrationNumber} (${formatKg(q.vehicle.capacityKg)})`}
          </p>
        </div>
        <div className="text-right">
          <p className="num text-lg font-semibold">{formatMoney(q.amount, q.currencyCode)}</p>
          <Pill tone={quoteTone[q.status]}>{quoteLabel[q.status]}</Pill>
        </div>
      </div>
      {q.message && <p className="mt-2 text-sm text-muted-foreground">“{q.message}”</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-3">
          <span>Valid until {formatDateTime(q.validUntil)}</span>
          {q.isReturnLoad && (
            <span className="inline-flex items-center gap-1">
              <Repeat className="size-3" /> Return trip, often cheaper
            </span>
          )}
        </span>
        {canDecide && q.status === "PENDING" && (
          <span className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={reject.isPending}
              onClick={() => reject.mutate(undefined, { onSuccess: () => toast.success("Quotation declined"), onError: (e) => toast.error(errorMessage(e)) })}
            >
              <X /> Decline
            </Button>
            <Button size="sm" onClick={() => setConfirming(true)}>
              <Check /> Accept
            </Button>
          </span>
        )}
      </div>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Accept {name}'s quotation?</DialogTitle>
            <DialogDescription>
              You agree to pay <span className="num font-medium text-foreground">{formatMoney(q.amount, q.currencyCode)}</span> for this transport. The other quotations will be declined
              and {name} will assign a vehicle and driver.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Not yet
            </Button>
            <Button
              disabled={accept.isPending}
              onClick={() =>
                accept.mutate(undefined, {
                  onSuccess: () => {
                    setConfirming(false)
                    toast.success("Booking confirmed", { description: `${name} has been notified.` })
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              {accept.isPending && <Loader2 className="animate-spin" />}
              Accept quotation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function BookingDetailView({ id, backTo, backLabel = "Back", quoteAction, receiptPath }: { id: string; backTo: string; backLabel?: string; quoteAction?: (b: BookingDetail) => React.ReactNode; receiptPath?: (paymentId: string) => string }) {
  const q = useBooking(id)
  const cancel = useBookingAction((reason: string) => api(`/bookings/${id}/cancel`, { method: "POST", body: { reason } }))
  const confirm = useBookingAction(() => api(`/bookings/${id}/confirm-delivery`, { method: "POST" }))
  const [cancelOpen, setCancelOpen] = useState(false)
  const [reason, setReason] = useState("")

  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const b = q.data
  const isCustomer = b.viewer.isCustomer
  const pendingQuotes = b.quotations.filter((x) => x.status === "PENDING").length

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link to={backTo}>
          <ArrowLeft /> {backLabel}
        </Link>
      </Button>

      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <DivisionDot division={b.division} /> {divisionLabel[b.division]} · {b.service.name}
          </p>
          <h1 className="num mt-1 text-2xl font-semibold">{b.reference}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <BookingStatusBadge status={b.status} />
            <span className="text-xs text-muted-foreground">Requested {formatDateTime(b.createdAt)}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {quoteAction?.(b)}
          {isCustomer && b.status === "DELIVERED" && (
            <Button
              disabled={confirm.isPending}
              onClick={() => confirm.mutate(undefined, { onSuccess: () => toast.success("Thanks! Delivery confirmed."), onError: (e) => toast.error(errorMessage(e)) })}
            >
              <CircleCheck /> Confirm delivery
            </Button>
          )}
          {isCustomer && CANCELLABLE.includes(b.status) && (
            <Button variant="outline" onClick={() => setCancelOpen(true)}>
              Cancel booking
            </Button>
          )}
        </div>
      </div>

      {b.status === "CANCELLED" && b.cancellationReason && (
        <p className="rounded-lg border bg-muted/50 px-4 py-3 text-sm">
          Cancelled {formatDateTime(b.cancelledAt)}: {b.cancellationReason}
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card className="shadow-none">
            <CardContent className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
              <Place label="Pickup" place={b.pickupLocation} phone={b.pickupContactPhone} />
              <ArrowRight className="hidden size-4 text-muted-foreground sm:block" />
              <Place label="Delivery" place={b.dropoffLocation} phone={b.dropoffContactPhone} />
            </CardContent>
          </Card>

          {b.status !== "CANCELLED" && <TripLiveMap booking={b} />}

          <Card className="shadow-none">
            <CardHeader>
              <CardTitle>What's being moved</CardTitle>
              <CardDescription>{b.cargoDescription}</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <Detail label="When">
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="size-3.5 text-muted-foreground" />
                    {b.scheduledFor ? formatDateTime(b.scheduledFor) : "As soon as possible"}
                  </span>
                </Detail>
                {b.estimatedDistanceKm && (
                  <Detail label="Distance by road">
                    <span className="num">{Number(b.estimatedDistanceKm).toLocaleString("en", { maximumFractionDigits: 1 })} km</span>
                    {b.estimatedDurationMinutes != null && <span className="text-muted-foreground"> · {formatDuration(b.estimatedDurationMinutes)}</span>}
                  </Detail>
                )}
                {b.vehicleCategory && <Detail label="Vehicle">{b.vehicleCategory.name}</Detail>}
                {b.weightKg != null && <Detail label="Weight">{formatKg(b.weightKg)}</Detail>}
                {b.loadType && <Detail label="Load">{b.loadType === "FULL_TRUCKLOAD" ? "Full truck" : "Shared truck"}</Detail>}
                {b.division === "MOVING" && <Detail label="Loading helpers">{b.loadingHelpers ? formatInt(b.loadingHelpers) : "None"}</Detail>}
                {b.material && (
                  <Detail label="Material">
                    {b.material.name} · <span className="num">{Number(b.materialQuantity)}</span> {b.materialUnit ? unitLabel[b.materialUnit] : ""}
                  </Detail>
                )}
                {b.pickupLocation.countryCode !== b.dropoffLocation.countryCode && (
                  <Detail label="Route">
                    <span className="inline-flex items-center gap-1">
                      <Globe2 className="size-3.5" /> Cross-border
                    </span>
                  </Detail>
                )}
              </dl>
              {b.notes && <p className="mt-4 rounded-md bg-muted/50 px-3 py-2 text-sm">{b.notes}</p>}
            </CardContent>
          </Card>

          <BookingPhotos booking={b} />

          {(isCustomer || b.viewer.isAdmin || b.quotations.length > 0) && b.status !== "CANCELLED" && (
            <Card className="shadow-none">
              <CardHeader>
                <CardTitle>Quotations</CardTitle>
                <CardDescription>
                  {isCustomer
                    ? b.status === "AWAITING_QUOTES"
                      ? "Verified transporters with the right vehicle can see your request. Quotations will appear here."
                      : pendingQuotes
                        ? `Compare ${pendingQuotes} offer${pendingQuotes > 1 ? "s" : ""} and accept the one you want. Lowest price first.`
                        : "Your chosen offer"
                    : b.viewer.isAdmin
                      ? "All offers on this booking"
                      : "Your offer"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {b.quotations.length === 0 ? (
                  <EmptyState icon={Package} title="No quotations yet" description="You'll get a notification when the first one arrives." />
                ) : (
                  b.quotations.map((x) => <QuotationCard key={x.id} q={x} booking={b} canDecide={isCustomer && b.status === "QUOTED"} />)
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          {receiptPath && <PaymentCard booking={b} receiptPath={receiptPath} />}
          <Card className="shadow-none">
            <CardHeader>
              <CardTitle>Price</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Transport</span>
                <span className="num font-medium">{b.agreedPrice ? formatMoney(b.agreedPrice, b.currencyCode) : "Not agreed yet"}</span>
              </div>
              {b.materialCost && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Material ({Number(b.materialQuantity)} × {formatMoney(b.materialUnitPrice, b.currencyCode)})
                  </span>
                  <span className="num font-medium">{formatMoney(b.materialCost, b.currencyCode)}</span>
                </div>
              )}
              {b.viewer.isAdmin && b.commissionAmount && (
                <div className="flex justify-between border-t pt-2">
                  <span className="text-muted-foreground">Platform commission</span>
                  <span className="num">{formatMoney(b.commissionAmount, b.currencyCode)}</span>
                </div>
              )}
              {b.agreedPrice && (
                <div className="flex justify-between border-t pt-2 font-medium">
                  <span>Total</span>
                  <span className="num">{formatMoney(Number(b.agreedPrice) + Number(b.materialCost ?? 0), b.currencyCode)}</span>
                </div>
              )}
              {!b.viewer.isCustomer && b.agreedPrice && (
                <p className="pt-1 text-xs text-muted-foreground">{b.paidAt ? `Paid ${formatDateTime(b.paidAt)}` : "Not paid yet. The truck can be dispatched once the customer pays."}</p>
              )}
            </CardContent>
          </Card>

          {b.supplierCompany && (
            <Card className="shadow-none">
              <CardHeader>
                <CardTitle>Supplier</CardTitle>
                <CardDescription>{b.supplierCompany.tradingName ?? b.supplierCompany.legalName}</CardDescription>
              </CardHeader>
              <CardContent className="text-sm">
                <a href={`tel:${b.supplierCompany.phone}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                  <Phone className="size-3.5" /> {b.supplierCompany.phone}
                </a>
              </CardContent>
            </Card>
          )}

          <Card className="shadow-none">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Truck className="size-4" /> Trip
              </CardTitle>
              {b.trip && (
                <CardDescription>
                  <TripStatusBadge status={b.trip.status} />
                </CardDescription>
              )}
            </CardHeader>
            <CardContent>
              {!b.trip ? (
                <p className="text-sm text-muted-foreground">
                  {b.status === "CONFIRMED" ? "The transporter is assigning a vehicle and driver." : "A trip starts once a quotation is accepted and a driver is assigned."}
                </p>
              ) : (
                <div className="space-y-4 text-sm">
                  <div>
                    <p className="font-medium">{b.trip.driver.user.fullName}</p>
                    <p className="text-muted-foreground">
                      {b.trip.vehicle.category.name} · <span className="num">{b.trip.vehicle.registrationNumber}</span>
                    </p>
                    {b.trip.driver.user.phone && (
                      <a href={`tel:${b.trip.driver.user.phone}`} className="mt-1 inline-flex items-center gap-1 text-primary hover:underline">
                        <Phone className="size-3.5" /> {b.trip.driver.user.phone}
                      </a>
                    )}
                  </div>
                  {b.trip.deliveredQuantity && b.materialQuantity && (
                    <p className={cn("rounded-md px-3 py-2", Number(b.trip.deliveredQuantity) < Number(b.materialQuantity) ? "bg-warning-soft" : "bg-success-soft")}>
                      Delivered <span className="num font-medium">{Number(b.trip.deliveredQuantity)}</span> of <span className="num">{Number(b.materialQuantity)}</span> {b.materialUnit ? unitLabel[b.materialUnit] : ""} ordered
                    </p>
                  )}
                  <ol className="relative space-y-3 border-l pl-4" aria-label="Trip progress">
                    {b.trip.events.map((e) => (
                      <li key={e.id}>
                        <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full border-2 border-background bg-primary" aria-hidden />
                        <p className="font-medium">{e.status ? tripStatusLabel[e.status] : "Update"}</p>
                        {e.note && <p className="text-muted-foreground">{e.note}</p>}
                        <p className="text-xs text-muted-foreground">{formatDateTime(e.recordedAt)}</p>
                      </li>
                    ))}
                  </ol>
                  <p className="text-xs text-muted-foreground">Steps are confirmed by the driver. Live position shows on the map while the driver shares location.</p>
                </div>
              )}
            </CardContent>
          </Card>
          {b.completedAt && <p className="text-center text-xs text-muted-foreground">Completed {formatDate(b.completedAt)}</p>}
        </div>
      </div>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel {b.reference}?</DialogTitle>
            <DialogDescription>Transporters who quoted will be told it's cancelled. This can't be undone.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="cancel-reason">Reason</Label>
            <Textarea id="cancel-reason" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Keep booking
            </Button>
            <Button
              variant="destructive"
              disabled={cancel.isPending || reason.trim().length < 3}
              onClick={() =>
                cancel.mutate(reason.trim(), {
                  onSuccess: () => {
                    setCancelOpen(false)
                    toast.success("Booking cancelled")
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              Cancel booking
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
