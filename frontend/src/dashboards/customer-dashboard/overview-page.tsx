import { useQuery } from "@tanstack/react-query"
import { Link, useNavigate } from "react-router"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { BASE } from "./base"
import { CircleDollarSign, ClipboardList, HardHat, PackageCheck, Sofa, Truck } from "lucide-react"
import { useAuth } from "@/auth/auth-provider"
import { api } from "@/lib/api/client"
import { formatInt, formatMoney } from "@/lib/format"
import type { BookingSummary } from "@/types/domain"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { BookingsTable } from "@/components/shared/bookings-table"
import { DivisionDot } from "@/components/shared/division-dot"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { StatCard, StatGrid } from "@/components/shared/stat-card"

interface CustomerDashboard {
  counts: { total: number; open: number; active: number; completed: number; cancelled: number }
  totalPaid: { amount: string; currencyCode: string }
  recentBookings: BookingSummary[]
}

const services = [
  { division: "FREIGHT" as const, icon: Truck, name: "TumaLink Freight", text: "Full and part loads across Rwanda and to Uganda, Kenya, Tanzania, Burundi and DR Congo." },
  { division: "MATERIALS" as const, icon: HardHat, name: "TumaLink Materials", text: "Sand, gravel, stones, murram and soil delivered to site, plus tipper and equipment hire." },
  { division: "MOVING" as const, icon: Sofa, name: "TumaLink Moving", text: "House and office moves, furniture, appliances and gym equipment." },
]

export function CustomerOverviewPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const q = useQuery({ queryKey: ["dashboard", "customer"], queryFn: () => api<CustomerDashboard>("/dashboards/customer") })
  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const d = q.data

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${user?.fullName.split(" ")[0]}`}
        description="Your bookings and deliveries across TumaLink."
        actions={
          <Button asChild>
            <Link to={`${BASE}/new`}>
              <Plus /> New booking
            </Link>
          </Button>
        }
      />
      <StatGrid>
        <StatCard label="Waiting for quotes" icon={ClipboardList} value={formatInt(d.counts.open)} />
        <StatCard label="In progress" icon={Truck} value={formatInt(d.counts.active)} />
        <StatCard label="Delivered" icon={PackageCheck} value={formatInt(d.counts.completed)} hint={d.counts.cancelled ? `${formatInt(d.counts.cancelled)} cancelled` : undefined} />
        <StatCard label="Total paid" icon={CircleDollarSign} value={formatMoney(d.totalPaid.amount, d.totalPaid.currencyCode)} hint="Confirmed payments only" />
      </StatGrid>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>Your bookings</CardTitle>
          <CardDescription>Most recent first</CardDescription>
        </CardHeader>
        <CardContent className={d.recentBookings.length ? "px-0" : undefined}>
          {d.recentBookings.length === 0 ? (
            <EmptyState icon={ClipboardList} title="No bookings yet" description="Request freight, construction materials or a move. Verified transporters will send you quotations."
              action={
                <Button asChild>
                  <Link to={`${BASE}/new`}>
                    <Plus /> New booking
                  </Link>
                </Button>
              }
            />
          ) : (
            <BookingsTable bookings={d.recentBookings} onOpen={(id) => navigate(`${BASE}/bookings/${id}`)} />
          )}
        </CardContent>
      </Card>

      <section aria-label="TumaLink services" className="grid gap-3 md:grid-cols-3">
        {services.map((s) => (
          <Card key={s.division} className="gap-2 px-4 py-4 shadow-none">
            <div className="flex items-center gap-2">
              <DivisionDot division={s.division} />
              <p className="text-sm font-medium">{s.name}</p>
            </div>
            <p className="text-sm text-muted-foreground">{s.text}</p>
          </Card>
        ))}
      </section>
    </div>
  )
}
