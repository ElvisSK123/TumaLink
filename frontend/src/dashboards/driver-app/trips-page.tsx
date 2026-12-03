import { useQuery } from "@tanstack/react-query"
import { Route } from "lucide-react"
import { api } from "@/lib/api/client"
import { formatDateTime } from "@/lib/format"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { TripStatusBadge } from "@/components/shared/status-badge"
import { TripCard, type DriverTrip } from "./trip-card"

export const useDriverTrips = () => useQuery({ queryKey: ["driver", "trips"], queryFn: () => api<{ items: DriverTrip[] }>("/trips/mine"), refetchInterval: 30_000 })

/** Active trips with step buttons, and the driver's trip history. */
export function DriverTripsPage() {
  const q = useDriverTrips()
  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const active = q.data.items.filter((t) => t.nextStatus)
  const done = q.data.items.filter((t) => !t.nextStatus)

  return (
    <div className="space-y-6">
      <PageHeader title="My trips" description="Update each step as you go. The customer is notified automatically." />
      {active.length === 0 ? <EmptyState icon={Route} title="No active trips" description="Your company assigns trips to you while you're available." /> : active.map((t) => <TripCard key={t.id} trip={t} />)}
      {done.length > 0 && (
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>History</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {done.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="num font-medium">{t.booking.reference}</span>
                  <span className="hidden text-muted-foreground sm:inline">
                    {t.booking.pickupLocation.city} → {t.booking.dropoffLocation.city}
                  </span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(t.events.at(-1)?.recordedAt ?? t.createdAt)}</span>
                  <TripStatusBadge status={t.status} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
