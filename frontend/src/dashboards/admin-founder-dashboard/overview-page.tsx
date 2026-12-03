import { useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Link } from "react-router"
import { ArrowDownRight, ArrowRight, ArrowUpRight, Globe2, Minus } from "lucide-react"
import { api } from "@/lib/api/client"
import { companyTypeLabel, formatDate, formatInt, formatMoneyCompact, formatPercent, roleLabel } from "@/lib/format"
import type { RoleKey } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { DivisionDot } from "@/components/shared/division-dot"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { cn } from "@/lib/utils"
import type { Division } from "@/types/domain"
import type { AnalyticsRange, PlatformAnalytics } from "./analytics-types"
import { DivisionChart, RevenueChart } from "./overview-charts"

const rangeText: Record<AnalyticsRange, string> = { "30d": "Last 30 days", "90d": "Last 90 days", "12m": "Last 12 months" }

function Delta({ now, before, rate, lowerIsBetter }: { now: number | null; before: number | null; rate?: boolean; lowerIsBetter?: boolean }) {
  if (now == null || before == null || (!rate && before === 0)) return <span className="text-xs text-muted-foreground">No earlier data to compare</span>
  const diff = rate ? (now - before) * 100 : (now - before) / before
  const flat = Math.abs(diff) < 0.0005
  const good = flat ? null : diff > 0 !== !!lowerIsBetter
  const Icon = flat ? Minus : diff > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground">
      <span className={cn("num inline-flex items-center gap-0.5 font-medium", good === true && "text-success", good === false && "text-destructive")}>
        <Icon className="size-3.5" aria-hidden />
        {rate ? `${diff >= 0 ? "+" : ""}${diff.toFixed(1)} pts` : `${diff >= 0 ? "+" : ""}${(diff * 100).toFixed(1)}%`}
      </span>
      vs previous period
    </span>
  )
}

function Kpi({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <Card className="gap-1.5 px-4 py-4 shadow-none">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="num text-2xl font-semibold tracking-tight">{value}</p>
      {children}
    </Card>
  )
}

export function AdminOverviewPage() {
  const [range, setRange] = useState<AnalyticsRange>("30d")
  const q = useQuery({ queryKey: ["admin", "analytics", range], queryFn: () => api<PlatformAnalytics>("/admin/analytics", { query: { range } }), placeholderData: keepPreviousData })

  const header = (
    <PageHeader
      title="Platform overview"
      description="Live figures from the TumaLink database."
      actions={
        <Tabs value={range} onValueChange={(v) => setRange(v as AnalyticsRange)}>
          <TabsList aria-label="Reporting period">
            <TabsTrigger value="30d">30 days</TabsTrigger>
            <TabsTrigger value="90d">90 days</TabsTrigger>
            <TabsTrigger value="12m">12 months</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    />
  )
  if (q.isPending) return <PageSkeleton />
  if (q.isError) return (<div className="space-y-6">{header}<QueryError error={q.error} onRetry={() => q.refetch()} /></div>)
  const d = q.data
  const c = d.current
  const p = d.previous
  const cur = d.currencyCode
  const pending = d.attention.pendingCompanies + d.attention.pendingVehicles + d.attention.pendingDrivers
  const companiesByType = (["TRANSPORT_COMPANY", "OWNER_OPERATOR", "MATERIAL_SUPPLIER"] as const).map((t) => ({
    type: t,
    total: d.companies.filter((x) => x.type === t).reduce((s, x) => s + x.count, 0),
    verified: d.companies.filter((x) => x.type === t && x.verificationStatus === "VERIFIED").reduce((s, x) => s + x.count, 0),
  }))

  return (
    <div className="space-y-6">
      {header}

      <section aria-label={`Key metrics, ${rangeText[range]}`} className="space-y-2">
        <h2 className="text-sm font-medium text-muted-foreground">Key metrics · {rangeText[range]}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Platform revenue" value={formatMoneyCompact(c.platformRevenue, cur)}>
            <Delta now={Number(c.platformRevenue)} before={Number(p.platformRevenue)} />
          </Kpi>
          <Kpi label="Transportation value" value={formatMoneyCompact(c.transportValue, cur)}>
            <Delta now={Number(c.transportValue)} before={Number(p.transportValue)} />
          </Kpi>
          <Kpi label="Completed bookings" value={formatInt(c.completedBookings)}>
            <Delta now={c.completedBookings} before={p.completedBookings} />
          </Kpi>
          <Kpi label="Booking conversion" value={formatPercent(c.conversionRate)}>
            <Delta now={c.conversionRate} before={p.conversionRate} rate />
          </Kpi>
          <Kpi label="Registered users" value={formatInt(d.users.total)}>
            <span className="text-xs text-muted-foreground">
              <span className="num font-medium text-foreground">+{formatInt(d.users.newInPeriod)}</span> in this period
            </span>
          </Kpi>
          <Kpi label="Active transport operators" value={formatInt(c.activeOperators)}>
            <span className="text-xs text-muted-foreground">Ran at least one trip in this period</span>
          </Kpi>
          <Kpi label="Verified vehicles" value={formatInt(d.vehicles.VERIFIED ?? 0)}>
            <span className="text-xs text-muted-foreground">{formatInt(d.vehicles.PENDING ?? 0)} waiting for review</span>
          </Kpi>
          <Kpi label="Cancellation rate" value={formatPercent(c.cancellationRate)}>
            <Delta now={c.cancellationRate} before={p.cancellationRate} rate lowerIsBetter />
          </Kpi>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <RevenueChart data={d.monthly} currency={cur} />
        </div>
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>Needs attention</CardTitle>
            <CardDescription>Right now</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {[
              ["Companies to verify", d.attention.pendingCompanies],
              ["Vehicles to verify", d.attention.pendingVehicles],
              ["Drivers to verify", d.attention.pendingDrivers],
              ["Open disputes", d.attention.openDisputes],
              ["Requests waiting over 24h", d.attention.staleRequests],
            ].map(([label, n]) => (
              <div key={label as string} className="flex items-center justify-between py-1">
                <span>{label}</span>
                <span className={cn("num font-medium", (n as number) > 0 && "text-warning")}>{formatInt(n as number)}</span>
              </div>
            ))}
            {pending > 0 && (
              <Button asChild size="sm" className="mt-2 w-full">
                <Link to="/admin/verifications">
                  Review {formatInt(pending)} pending <ArrowRight />
                </Link>
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <DivisionChart data={d.monthly} />
        </div>
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>Who's on TumaLink</CardTitle>
            <CardDescription>All registered accounts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <ul className="space-y-1.5">
              {d.users.byRole.length === 0 && <li className="text-muted-foreground">No accounts yet.</li>}
              {d.users.byRole.map((r) => (
                <li key={r.role} className="flex justify-between">
                  <span>{roleLabel[r.role as RoleKey] ?? r.role}</span>
                  <span className="num font-medium">{formatInt(r.users)}</span>
                </li>
              ))}
            </ul>
            <div className="border-t pt-3">
              <p className="mb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">Businesses (verified / total)</p>
              <ul className="space-y-1.5">
                {companiesByType.map((t) => (
                  <li key={t.type} className="flex justify-between">
                    <span>{companyTypeLabel[t.type]}</span>
                    <span className="num font-medium">
                      {formatInt(t.verified)} / {formatInt(t.total)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>Popular routes</CardTitle>
            <CardDescription>{rangeText[range]} · excluding cancelled</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">Route</TableHead>
                  <TableHead className="text-right">Bookings</TableHead>
                  <TableHead className="pr-4 text-right">Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.routes.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                      No bookings in this period.
                    </TableCell>
                  </TableRow>
                )}
                {d.routes.map((r) => (
                  <TableRow key={`${r.division}-${r.origin}-${r.destination}`}>
                    <TableCell className="pl-4">
                      <span className="flex items-center gap-2 font-medium">
                        <DivisionDot division={r.division as Division} />
                        {r.origin} <ArrowRight className="size-3 text-muted-foreground" /> {r.destination}
                        {r.crossBorder && <Globe2 className="size-3.5 text-muted-foreground" aria-label="Cross-border" />}
                      </span>
                    </TableCell>
                    <TableCell className="num text-right">{formatInt(r.bookings)}</TableCell>
                    <TableCell className="num pr-4 text-right">{formatMoneyCompact(r.value, cur)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>Popular construction materials</CardTitle>
            <CardDescription>{rangeText[range]} · excluding cancelled</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">Material</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead className="text-right">Orders</TableHead>
                  <TableHead className="pr-4 text-right">Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.materials.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                      No material orders in this period.
                    </TableCell>
                  </TableRow>
                )}
                {d.materials.map((m) => (
                  <TableRow key={`${m.material}-${m.unit}`}>
                    <TableCell className="pl-4 font-medium">{m.material}</TableCell>
                    <TableCell className="num text-right">
                      {formatInt(Number(m.quantity))} {m.unit === "CUBIC_METRE" ? "m³" : m.unit?.toLowerCase()}
                    </TableCell>
                    <TableCell className="num text-right">{formatInt(m.orders)}</TableCell>
                    <TableCell className="num pr-4 text-right">{formatMoneyCompact(m.value, cur)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>Latest sign-ups</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableBody>
              {d.recentSignups.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="pl-4">
                    <p className="font-medium">{u.fullName}</p>
                    <p className="text-xs text-muted-foreground">{u.email}</p>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{u.roles.map((r) => roleLabel[r as RoleKey] ?? r).join(", ")}</TableCell>
                  <TableCell className="num pr-4 text-right text-muted-foreground">{formatDate(u.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-3 px-4 text-xs text-muted-foreground">
            Figures in {cur}. Updated {formatDate(d.generatedAt)}. Revenue only counts payments confirmed by the payment provider.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
