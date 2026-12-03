import { useNavigate } from "react-router"
import { ArrowRight, Repeat, Send } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api/client"
import { errorMessage } from "@/lib/api/errors"
import { useBookingAction } from "@/features/bookings/bookings-api"
import { formatDateTime, formatMoney } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { Pill } from "@/components/shared/status-badge"
import { useMyQuotations } from "./transport-api"

const tone = { PENDING: "info", ACCEPTED: "success", REJECTED: "neutral", WITHDRAWN: "neutral", EXPIRED: "neutral" } as const
const label = { PENDING: "Waiting for customer", ACCEPTED: "Won", REJECTED: "Not chosen", WITHDRAWN: "Withdrawn", EXPIRED: "Expired" } as const

export function QuotationsPage({ basePath }: { basePath: string }) {
  const navigate = useNavigate()
  const q = useMyQuotations()
  const withdraw = useBookingAction((id: string) => api(`/quotations/${id}/withdraw`, { method: "POST" }))
  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const items = q.data.items

  return (
    <div className="space-y-6">
      <PageHeader title="My quotations" description="Every offer you've sent and what happened to it." />
      {items.length === 0 ? (
        <EmptyState icon={Send} title="No quotations yet" description="Send your first quote from the booking requests page." />
      ) : (
        <Card className="py-0 shadow-none">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Booking</TableHead>
                <TableHead className="hidden md:table-cell">Route</TableHead>
                <TableHead className="text-right">Your price</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Valid until</TableHead>
                <TableHead className="w-24 pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((x) => (
                <TableRow key={x.id} className="cursor-pointer" onClick={() => navigate(`${basePath}/bookings/${x.booking.id}`)}>
                  <TableCell className="pl-4">
                    <p className="num font-medium">{x.booking.reference}</p>
                    <p className="text-xs text-muted-foreground">{x.booking.service.name}</p>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    <span className="flex items-center gap-1.5">
                      {x.booking.pickupLocation.city} <ArrowRight className="size-3" /> {x.booking.dropoffLocation.city}
                    </span>
                  </TableCell>
                  <TableCell className="num text-right">
                    {formatMoney(x.amount, x.currencyCode)}
                    {x.isReturnLoad && <Repeat className="ml-1 inline size-3 text-muted-foreground" aria-label="Return trip" />}
                  </TableCell>
                  <TableCell>
                    <Pill tone={tone[x.status]}>{label[x.status]}</Pill>
                  </TableCell>
                  <TableCell className="num hidden text-muted-foreground lg:table-cell">{formatDateTime(x.validUntil)}</TableCell>
                  <TableCell className="pr-4 text-right">
                    {x.status === "PENDING" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={withdraw.isPending}
                        onClick={(e) => {
                          e.stopPropagation()
                          withdraw.mutate(x.id, { onSuccess: () => toast.success("Quotation withdrawn"), onError: (err) => toast.error(errorMessage(err)) })
                        }}
                      >
                        Withdraw
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  )
}
