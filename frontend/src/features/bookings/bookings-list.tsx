import { useState } from "react"
import { useNavigate } from "react-router"
import { ArrowRight, ClipboardList, Search } from "lucide-react"
import { bookingStatusLabel, divisionLabel, formatDate, formatMoney, formatInt } from "@/lib/format"
import type { BookingStatus, Division } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { DivisionDot } from "@/components/shared/division-dot"
import { EmptyState } from "@/components/shared/empty-state"
import { QueryError } from "@/components/shared/query-state"
import { BookingStatusBadge } from "@/components/shared/status-badge"
import { useBookingList, type BookingFilters } from "./bookings-api"

const statuses = Object.keys(bookingStatusLabel) as BookingStatus[]

/** Searchable, filterable, paginated booking table. Rows open the booking. */
export function BookingsList({ scope, detailPath, emptyAction, showCustomer }: { scope: "mine" | "admin"; detailPath: (id: string) => string; emptyAction?: React.ReactNode; showCustomer?: boolean }) {
  const navigate = useNavigate()
  const [filters, setFilters] = useState<BookingFilters>({ page: 1 })
  const [search, setSearch] = useState("")
  const q = useBookingList(scope, filters)
  const set = (patch: Partial<BookingFilters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }))
  const filtered = !!(filters.status || filters.division || filters.search)

  return (
    <div className="space-y-4">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault()
          set({ search: search.trim() || undefined })
        }}
      >
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-8" placeholder={showCustomer ? "Reference, cargo or customer" : "Reference or cargo"} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search bookings" />
        </div>
        <Select value={filters.status ?? "all"} onValueChange={(v) => set({ status: v === "all" ? undefined : (v as BookingStatus) })}>
          <SelectTrigger className="sm:w-48" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {statuses.map((s) => (
              <SelectItem key={s} value={s}>
                {bookingStatusLabel[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filters.division ?? "all"} onValueChange={(v) => set({ division: v === "all" ? undefined : (v as Division) })}>
          <SelectTrigger className="sm:w-48" aria-label="Filter by service">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All services</SelectItem>
            {(Object.keys(divisionLabel) as Division[]).map((d) => (
              <SelectItem key={d} value={d}>
                {divisionLabel[d]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>

      {q.isError ? (
        <QueryError error={q.error} onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : q.data.items.length === 0 ? (
        <EmptyState icon={ClipboardList} title={filtered ? "No bookings match" : "No bookings yet"} description={filtered ? "Try a different filter." : undefined} action={filtered ? undefined : emptyAction} />
      ) : (
        <Card className="py-0 shadow-none">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Booking</TableHead>
                {showCustomer && <TableHead className="hidden lg:table-cell">Customer</TableHead>}
                <TableHead className="hidden md:table-cell">Route</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Quotes</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Price</TableHead>
                <TableHead className="hidden pr-4 text-right md:table-cell">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {q.data.items.map((b) => (
                <TableRow
                  key={b.id}
                  tabIndex={0}
                  role="link"
                  aria-label={`Open booking ${b.reference}`}
                  className="cursor-pointer focus-visible:bg-muted focus-visible:outline-none"
                  onClick={() => navigate(detailPath(b.id))}
                  onKeyDown={(e) => e.key === "Enter" && navigate(detailPath(b.id))}
                >
                  <TableCell className="pl-4">
                    <p className="num font-medium">{b.reference}</p>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <DivisionDot division={b.division} /> {b.service.name}
                    </p>
                  </TableCell>
                  {showCustomer && <TableCell className="hidden lg:table-cell">{b.customer?.fullName}</TableCell>}
                  <TableCell className="hidden md:table-cell">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="max-w-32 truncate">{b.pickupLocation.city}</span>
                      <ArrowRight className="size-3 shrink-0" />
                      <span className="max-w-32 truncate">{b.dropoffLocation.city}</span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <BookingStatusBadge status={b.status} />
                  </TableCell>
                  <TableCell className="num hidden text-right sm:table-cell">{formatInt(b._count.quotations)}</TableCell>
                  <TableCell className="num hidden text-right sm:table-cell">{b.agreedPrice ? formatMoney(b.agreedPrice, b.currencyCode) : <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="num hidden pr-4 text-right text-muted-foreground md:table-cell">{formatDate(b.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              {formatInt(q.data.total)} booking{q.data.total === 1 ? "" : "s"} · page {q.data.page} of {q.data.totalPages}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={filters.page <= 1} onClick={() => set({ page: filters.page - 1 })}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={filters.page >= q.data.totalPages} onClick={() => set({ page: filters.page + 1 })}>
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
