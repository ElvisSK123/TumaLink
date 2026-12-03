import { useQuery } from "@tanstack/react-query"
import { Link, useNavigate } from "react-router"
import { CircleDollarSign, ClipboardList, Mountain, PackageCheck } from "lucide-react"
import { api } from "@/lib/api/client"
import { formatInt, formatMoney, unitLabel } from "@/lib/format"
import type { BookingSummary, MaterialUnit, VerificationStatus } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { BookingsTable } from "@/components/shared/bookings-table"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { StatCard, StatGrid } from "@/components/shared/stat-card"
import { VerificationNotice } from "@/components/shared/verification-notice"

interface SupplierDashboard {
  company: { id: string; legalName: string; tradingName: string | null; verificationStatus: VerificationStatus; verificationNote: string | null }
  catalog: { total: number; available: number }
  orders: { open: number; active: number; delivered: number; cancelled: number }
  revenue: { currencyCode: string; thisMonth: string; allTime: string }
  recentOrders: (BookingSummary & { materialQuantity: string | null; materialUnit: MaterialUnit | null; material: { name: string } | null })[]
}

export function SupplierOverviewPage({ basePath }: { basePath: string }) {
  const navigate = useNavigate()
  const q = useQuery({ queryKey: ["dashboard", "supplier"], queryFn: () => api<SupplierDashboard>("/dashboards/supplier") })
  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const d = q.data
  const name = d.company.tradingName ?? d.company.legalName

  return (
    <div className="space-y-6">
      <PageHeader title={name} description="Material orders, deliveries and revenue." />
      <VerificationNotice status={d.company.verificationStatus} subject={name} note={d.company.verificationNote} />
      <StatGrid>
        <StatCard label="Revenue this month" icon={CircleDollarSign} value={formatMoney(d.revenue.thisMonth, d.revenue.currencyCode)} hint={`${formatMoney(d.revenue.allTime, d.revenue.currencyCode)} all time`} />
        <StatCard label="New orders" icon={ClipboardList} value={formatInt(d.orders.open)} hint={`${formatInt(d.orders.active)} being delivered`} />
        <StatCard label="Delivered orders" icon={PackageCheck} value={formatInt(d.orders.delivered)} hint={d.orders.cancelled ? `${formatInt(d.orders.cancelled)} cancelled` : undefined} />
        <StatCard label="Price list" icon={Mountain} value={formatInt(d.catalog.total)} hint={`${formatInt(d.catalog.available)} in stock`} />
      </StatGrid>
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>Recent orders</CardTitle>
          <CardDescription>Material deliveries where you are the supplier</CardDescription>
        </CardHeader>
        <CardContent className={d.recentOrders.length ? "px-0" : undefined}>
          {d.recentOrders.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No orders yet"
              description={d.catalog.total === 0 ? "Start by adding the materials you sell to your price list." : "Orders from customers will appear here."}
              action={
                d.catalog.total === 0 ? (
                  <Button asChild>
                    <Link to={`${basePath}/price-list`}>Set up price list</Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <BookingsTable
              bookings={d.recentOrders}
              onOpen={(id) => navigate(`${basePath}/orders/${id}`)}
              extra={{
                header: "Material",
                cell: (b) => {
                  const o = b as SupplierDashboard["recentOrders"][number]
                  return o.material ? `${o.material.name} · ${Number(o.materialQuantity)} ${o.materialUnit ? unitLabel[o.materialUnit] : ""}` : "—"
                },
              }}
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
