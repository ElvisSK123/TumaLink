import { useState } from "react"
import { Link } from "react-router"
import { ArrowRight, CalendarClock, Inbox, Send } from "lucide-react"
import { formatDateTime, formatKg, unitLabel } from "@/lib/format"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { DivisionDot } from "@/components/shared/division-dot"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { QuoteDialog } from "./quote-dialog"
import { useOpenRequests, type OpenRequest } from "./transport-api"

/** Open booking requests that match this business's verified vehicles. */
export function RequestsPage({ basePath }: { basePath: string }) {
  const q = useOpenRequests()
  const [quoting, setQuoting] = useState<OpenRequest | null>(null)
  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const { items, companyVerified, hasVerifiedVehicles } = q.data

  return (
    <div className="space-y-6">
      <PageHeader title="Booking requests" description="Jobs that need a vehicle type you have. Quote fast. Customers usually choose within a day." />
      {!companyVerified && (
        <Alert className="border-warning/30 bg-warning-soft">
          <AlertTitle>Your business isn't verified yet</AlertTitle>
          <AlertDescription>You can look at requests, but you can send quotations only after TumaLink verifies your business.</AlertDescription>
        </Alert>
      )}
      {!hasVerifiedVehicles ? (
        <EmptyState
          icon={Inbox}
          title="Register a vehicle to see requests"
          description="Requests are matched to the vehicle types you have. They appear once at least one of your vehicles is verified."
          action={
            <Button asChild>
              <Link to={`${basePath}/vehicles`}>Go to vehicles</Link>
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState icon={Inbox} title="No open requests right now" description="New requests for your vehicle types appear here automatically." />
      ) : (
        <div className="grid gap-3">
          {items.map((b) => (
            <Card key={b.id} className="gap-3 px-4 py-4 shadow-none">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <DivisionDot division={b.division} /> {b.service.name} · <span className="num">{b.reference}</span>
                  </p>
                  <p className="mt-1 flex items-center gap-2 font-medium">
                    {b.pickupLocation.city} <ArrowRight className="size-3.5 text-muted-foreground" /> {b.dropoffLocation.city}
                    {b.dropoffLocation.countryCode !== b.pickupLocation.countryCode && <span className="text-xs text-muted-foreground">({b.dropoffLocation.countryCode})</span>}
                  </p>
                  <p className="text-sm text-muted-foreground">{b.cargoDescription}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <Link to={`${basePath}/bookings/${b.id}`}>Details</Link>
                  </Button>
                  <Button size="sm" onClick={() => setQuoting(b)} disabled={!companyVerified}>
                    <Send /> Send quote
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="size-3.5" /> {b.scheduledFor ? formatDateTime(b.scheduledFor) : "As soon as possible"}
                </span>
                {b.vehicleCategory && <span>{b.vehicleCategory.name}</span>}
                {b.weightKg != null && <span className="num">{formatKg(b.weightKg)}</span>}
                {b.loadType && <span>{b.loadType === "FULL_TRUCKLOAD" ? "Full truck" : "Shared truck"}</span>}
                {b.material && (
                  <span className="num">
                    {b.material.name} {Number(b.materialQuantity)} {b.materialUnit ? unitLabel[b.materialUnit] : ""}
                  </span>
                )}
                {b.loadingHelpers > 0 && <span>{b.loadingHelpers} loading helpers</span>}
                <span>{b._count.quotations} quote{b._count.quotations === 1 ? "" : "s"} so far</span>
              </div>
            </Card>
          ))}
        </div>
      )}
      <QuoteDialog
        open={!!quoting}
        onOpenChange={(o) => !o && setQuoting(null)}
        booking={quoting ? { id: quoting.id, reference: quoting.reference, vehicleCategoryName: quoting.vehicleCategory?.name } : null}
      />
    </div>
  )
}
