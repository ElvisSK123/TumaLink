import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { BarChart3 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { EmptyState } from "@/components/shared/empty-state"
import { divisionLabel, formatCompact, formatMoney } from "@/lib/format"
import type { PlatformAnalytics } from "./analytics-types"

const monthLabel = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleString("en-GB", { month: "short", timeZone: "UTC" })

const revenueConfig = { revenue: { label: "Platform revenue", color: "var(--chart-1)" } } satisfies ChartConfig

export function RevenueChart({ data, currency }: { data: PlatformAnalytics["monthly"]; currency: string }) {
  const rows = data.map((m) => ({ label: monthLabel(m.month), revenue: Number(m.revenue) }))
  const total = rows.reduce((s, r) => s + r.revenue, 0)
  return (
    <Card className="h-full shadow-none">
      <CardHeader>
        <CardTitle>Monthly platform revenue</CardTitle>
        <CardDescription>
          Commission recorded in the ledger · last 12 months · <span className="num font-medium text-foreground">{formatMoney(total, currency)}</span>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {total === 0 ? (
          <EmptyState icon={BarChart3} className="flex-1" title="No revenue recorded yet" description="Commission appears here once bookings are paid and the payment provider confirms them." />
        ) : (
          <ChartContainer config={revenueConfig} className="aspect-auto min-h-64 w-full flex-1">
            <BarChart data={rows} margin={{ left: 4, right: 4, top: 8 }} accessibilityLayer>
              <CartesianGrid vertical={false} strokeDasharray="2 4" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={(v: number) => formatCompact(v)} />
              <ChartTooltip
                cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                content={<ChartTooltipContent hideIndicator formatter={(v) => <span className="num font-medium">{formatMoney(Number(v), currency)}</span>} />}
              />
              <Bar dataKey="revenue" fill="var(--color-revenue)" radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}

const divisionConfig = {
  FREIGHT: { label: divisionLabel.FREIGHT, color: "var(--chart-1)" },
  MATERIALS: { label: divisionLabel.MATERIALS, color: "var(--chart-3)" },
  MOVING: { label: divisionLabel.MOVING, color: "var(--chart-2)" },
} satisfies ChartConfig
const order = ["FREIGHT", "MATERIALS", "MOVING"]

export function DivisionChart({ data }: { data: PlatformAnalytics["monthly"] }) {
  const rows = data.map((m) => ({ label: monthLabel(m.month), FREIGHT: m.FREIGHT, MATERIALS: m.MATERIALS, MOVING: m.MOVING }))
  const total = rows.reduce((s, r) => s + r.FREIGHT + r.MATERIALS + r.MOVING, 0)
  return (
    <Card className="h-full shadow-none">
      <CardHeader>
        <CardTitle>Bookings by division</CardTitle>
        <CardDescription>All booking requests per month, including cancelled · last 12 months</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {total === 0 ? (
          <EmptyState icon={BarChart3} className="flex-1" title="No bookings yet" description="Freight, Materials and Moving requests will be charted here." />
        ) : (
          <ChartContainer config={divisionConfig} className="aspect-auto min-h-64 w-full flex-1">
            <BarChart data={rows} margin={{ left: 4, right: 4, top: 8 }} accessibilityLayer>
              <CartesianGrid vertical={false} strokeDasharray="2 4" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} />
              <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} itemSorter={(item) => order.indexOf(String(item.dataKey))} />
              <Bar dataKey="FREIGHT" stackId="a" fill="var(--color-FREIGHT)" stroke="var(--card)" strokeWidth={1} maxBarSize={36} />
              <Bar dataKey="MATERIALS" stackId="a" fill="var(--color-MATERIALS)" stroke="var(--card)" strokeWidth={1} maxBarSize={36} />
              <Bar dataKey="MOVING" stackId="a" fill="var(--color-MOVING)" stroke="var(--card)" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
