import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"
import { ArrowDownLeft, ArrowUpRight, Banknote, Clock3, Wallet } from "lucide-react"
import { api } from "@/lib/api/client"
import { formatDate, formatMoney, paymentMethodLabel } from "@/lib/format"
import type { PaymentMethod } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { StatCard, StatGrid } from "@/components/shared/stat-card"

interface Earnings {
  currencyCode: string
  earned: string
  paidOut: string
  balance: string
  upcoming: string
  entries: { id: string; type: "TRANSPORTER_EARNING" | "SUPPLIER_EARNING" | "PAYOUT"; amount: string; currencyCode: string; description: string | null; method: PaymentMethod | null; externalReference: string | null; createdAt: string; booking: { id: string; reference: string } | null }[]
}

/** Earnings statement for transporters and suppliers. Earnings count once the customer confirms delivery. */
export function EarningsPage({ bookingPath, upcomingLabel = "On the way" }: { bookingPath?: (id: string) => string; upcomingLabel?: string }) {
  const q = useQuery({ queryKey: ["earnings"], queryFn: () => api<Earnings>("/payments/earnings") })
  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const e = q.data
  const c = e.currencyCode

  return (
    <div className="space-y-6">
      <PageHeader title="Earnings" description="Your share of each job, after TumaLink's commission. It counts once the customer confirms delivery and is paid out by TumaLink finance." />
      <StatGrid>
        <StatCard label="Balance owed to you" icon={Wallet} value={formatMoney(e.balance, c)} hint="Earned minus payouts received" />
        <StatCard label="Total earned" icon={Banknote} value={formatMoney(e.earned, c)} />
        <StatCard label="Paid out to you" icon={ArrowUpRight} value={formatMoney(e.paidOut, c)} />
        <StatCard label={upcomingLabel} icon={Clock3} value={formatMoney(e.upcoming, c)} hint="Paid jobs not yet delivered and confirmed" />
      </StatGrid>
      {e.entries.length === 0 ? (
        <EmptyState icon={Banknote} title="No earnings yet" description="When a customer confirms delivery on one of your paid jobs, your share appears here." />
      ) : (
        <Card className="py-0 shadow-none">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Date</TableHead>
                <TableHead>Details</TableHead>
                <TableHead className="pr-4 text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {e.entries.map((x) => {
                const payout = x.type === "PAYOUT"
                return (
                  <TableRow key={x.id}>
                    <TableCell className="num pl-4 text-muted-foreground">{formatDate(x.createdAt)}</TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        {payout ? <ArrowUpRight className="size-4 text-muted-foreground" /> : <ArrowDownLeft className="size-4 text-success" />}
                        {payout ? (
                          <span>
                            Payout via {x.method ? paymentMethodLabel[x.method] : "transfer"} <span className="num text-muted-foreground">· ref {x.externalReference}</span>
                          </span>
                        ) : x.booking && bookingPath ? (
                          <Link to={bookingPath(x.booking.id)} className="hover:underline">
                            {x.description}
                          </Link>
                        ) : (
                          x.description
                        )}
                      </span>
                    </TableCell>
                    <TableCell className={`num pr-4 text-right ${payout ? "" : "text-success"}`}>
                      {payout ? "−" : "+"}
                      {formatMoney(x.amount, x.currencyCode)}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  )
}
