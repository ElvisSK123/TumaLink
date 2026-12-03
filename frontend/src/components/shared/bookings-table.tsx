import { ArrowRight } from "lucide-react"
import type { BookingSummary } from "@/types/domain"
import { divisionLabel, formatDate, formatMoney, placeLabel } from "@/lib/format"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { BookingStatusBadge } from "./status-badge"
import { DivisionDot } from "./division-dot"

export function BookingsTable({ bookings, extra, onOpen }: { bookings: BookingSummary[]; extra?: { header: string; cell: (b: BookingSummary) => React.ReactNode }; onOpen?: (id: string) => void }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="pl-4">Reference</TableHead>
          <TableHead className="hidden md:table-cell">Route</TableHead>
          <TableHead className="hidden lg:table-cell">Service</TableHead>
          {extra && <TableHead>{extra.header}</TableHead>}
          <TableHead>Status</TableHead>
          <TableHead className="hidden text-right sm:table-cell">Price</TableHead>
          <TableHead className="hidden pr-4 text-right sm:table-cell">Created</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {bookings.map((b) => (
          <TableRow
            key={b.id}
            {...(onOpen
              ? { tabIndex: 0, role: "link", "aria-label": `Open booking ${b.reference}`, className: "cursor-pointer focus-visible:bg-muted focus-visible:outline-none", onClick: () => onOpen(b.id), onKeyDown: (e: React.KeyboardEvent) => e.key === "Enter" && onOpen(b.id) }
              : {})}
          >
            <TableCell className="num pl-4 font-medium">{b.reference}</TableCell>
            <TableCell className="hidden md:table-cell">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="max-w-32 truncate">{placeLabel(b.pickupLocation)}</span>
                <ArrowRight className="size-3 shrink-0" />
                <span className="max-w-32 truncate">{placeLabel(b.dropoffLocation)}</span>
              </span>
            </TableCell>
            <TableCell className="hidden lg:table-cell">
              <span className="flex items-center gap-2 text-muted-foreground">
                <DivisionDot division={b.division} />
                {divisionLabel[b.division]}
              </span>
            </TableCell>
            {extra && <TableCell>{extra.cell(b)}</TableCell>}
            <TableCell>
              <BookingStatusBadge status={b.status} />
            </TableCell>
            <TableCell className="num hidden text-right sm:table-cell">{b.agreedPrice ? formatMoney(b.agreedPrice, b.currencyCode) : <span className="text-muted-foreground">Not agreed</span>}</TableCell>
            <TableCell className="num hidden pr-4 text-right text-muted-foreground sm:table-cell">{formatDate(b.createdAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
