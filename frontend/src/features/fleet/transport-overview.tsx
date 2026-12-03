import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"
import { AlertTriangle, CircleDollarSign, ClipboardList, Gauge, Route, Truck, UsersRound } from "lucide-react"
import { api } from "@/lib/api/client"
import { formatDate, formatInt, formatMoney } from "@/lib/format"
import type { BookingSummary, CompanyType, TripStatus, VerificationStatus } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { StatCard, StatGrid } from "@/components/shared/stat-card"
import { TripStatusBadge } from "@/components/shared/status-badge"
import { VerificationNotice } from "@/components/shared/verification-notice"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export interface TransportDashboard {
  company: { id: string; type: CompanyType; legalName: string; tradingName: string | null; verificationStatus: VerificationStatus; verificationNote: string | null }
  fleet: { total: number; verified: number; pendingVerification: number; available: number; onTrip: number; maintenance: number }
  drivers: { total: number; verified: number; available: number; onTrip: number }
  quotations: Record<string, number>
  openRequests: number
  earnings: { currencyCode: string; thisMonth: string; allTime: string }
  completedTrips: number
  activeTrips: { id: string; status: TripStatus; createdAt: string; vehicle: { registrationNumber: string }; driver: { user: { fullName: string } }; booking: BookingSummary }[]
  expiringDocuments: { id: string; registrationNumber: string; insuranceExpiresAt: string | null; authorizationExpiresAt: string | null }[]
}

export const useTransportDashboard = () => useQuery({ queryKey: ["dashboard", "transport"], queryFn: () => api<TransportDashboard>("/dashboards/transport") })

/** Overview shared by transport companies and truck owners; `variant` adjusts wording and emphasis. */
export function TransportOverview({ variant, basePath }: { variant: "company" | "owner"; basePath: string }) {
  const q = useTransportDashboard()
  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const d = q.data
  const name = d.company.tradingName ?? d.company.legalName
  const pendingQuotes = d.quotations.PENDING ?? 0

  return (
    <div className="space-y-6">
      <PageHeader title={variant === "owner" ? `Hello, ${name.split(" ")[0]}` : name} description={variant === "owner" ? "Your trucks, trips and earnings." : "Fleet, drivers, trips and earnings."} />
      <VerificationNotice status={d.company.verificationStatus} subject={variant === "owner" ? "Your business" : name} note={d.company.verificationNote} />

      <StatGrid>
        <StatCard label="Earnings this month" icon={CircleDollarSign} value={formatMoney(d.earnings.thisMonth, d.earnings.currencyCode)} hint={`${formatMoney(d.earnings.allTime, d.earnings.currencyCode)} all time`} />
        <StatCard label={variant === "owner" ? "My trucks" : "Fleet"} icon={Truck} value={formatInt(d.fleet.total)} hint={`${formatInt(d.fleet.verified)} verified · ${formatInt(d.fleet.available)} available now`} />
        <StatCard label="Drivers" icon={UsersRound} value={formatInt(d.drivers.total)} hint={`${formatInt(d.drivers.available)} available · ${formatInt(d.drivers.onTrip)} on a trip`} />
        <StatCard label="Completed trips" icon={Gauge} value={formatInt(d.completedTrips)} hint={`${formatInt(d.activeTrips.length)} in progress`} />
      </StatGrid>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="shadow-none xl:col-span-2">
          <CardHeader>
            <CardTitle>Trips in progress</CardTitle>
            <CardDescription>Live trips for your vehicles</CardDescription>
          </CardHeader>
          <CardContent className={d.activeTrips.length ? "px-0" : undefined}>
            {d.activeTrips.length === 0 ? (
              <EmptyState icon={Route} title="No trips in progress" description="Trips appear here once a customer accepts your quotation and you assign a driver." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">Booking</TableHead>
                    <TableHead>Vehicle</TableHead>
                    <TableHead className="hidden md:table-cell">Driver</TableHead>
                    <TableHead className="pr-4">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.activeTrips.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="num pl-4 font-medium">{t.booking.reference}</TableCell>
                      <TableCell className="num">{t.vehicle.registrationNumber}</TableCell>
                      <TableCell className="hidden md:table-cell">{t.driver.user.fullName}</TableCell>
                      <TableCell className="pr-4">
                        <TripStatusBadge status={t.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>Work and paperwork</CardTitle>
            <CardDescription>What needs your attention</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <ClipboardList className="size-4 text-muted-foreground" />
                <Link to={`${basePath}/requests`} className="hover:underline">
                  Open requests matching your trucks
                </Link>
              </span>
              <span className="num font-medium">{formatInt(d.openRequests)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <CircleDollarSign className="size-4 text-muted-foreground" /> Quotations awaiting the customer
              </span>
              <span className="num font-medium">{formatInt(pendingQuotes)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Truck className="size-4 text-muted-foreground" /> Vehicles awaiting verification
              </span>
              <span className="num font-medium">{formatInt(d.fleet.pendingVerification)}</span>
            </div>
            {d.expiringDocuments.length > 0 && (
              <div className="rounded-md border border-warning/30 bg-warning-soft p-3">
                <p className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="size-4 text-warning" /> Papers expiring within 30 days
                </p>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  {d.expiringDocuments.map((v) => (
                    <li key={v.id} className="num">
                      {v.registrationNumber}: {v.insuranceExpiresAt && `insurance ${formatDate(v.insuranceExpiresAt)}`}
                      {v.insuranceExpiresAt && v.authorizationExpiresAt && " · "}
                      {v.authorizationExpiresAt && `authorization ${formatDate(v.authorizationExpiresAt)}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {d.fleet.total === 0 && (
              <Button asChild className="w-full">
                <Link to={`${basePath}/vehicles`}>Register your first vehicle</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
