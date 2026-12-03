import { useState } from "react"
import { Link, useNavigate } from "react-router"
import { ArrowRight, CalendarClock, Loader2, Route, Truck } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api/client"
import { errorMessage } from "@/lib/api/errors"
import { useBookingAction } from "@/features/bookings/bookings-api"
import { formatDateTime, formatKg, formatMoney } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { TripStatusBadge } from "@/components/shared/status-badge"
import { useDispatchBoard, type DispatchBoard } from "./transport-api"
import { FleetLiveMap } from "@/features/tracking/fleet-live-map"

function DispatchRow({ job, board, basePath }: { job: DispatchBoard["awaitingDispatch"][number]; board: DispatchBoard; basePath: string }) {
  const suitable = board.availableVehicles.filter((v) => !job.vehicleCategory || v.categoryId === job.vehicleCategory.id)
  const quoted = job.quotations[0]?.vehicleId
  const initialVehicle = suitable.find((v) => v.id === quoted) ?? suitable[0]
  const [vehicleId, setVehicleId] = useState(initialVehicle?.id ?? "")
  const vehicle = suitable.find((v) => v.id === vehicleId)
  const [driverId, setDriverId] = useState(board.availableDrivers.find((d) => d.id === vehicle?.assignedDriverId)?.id ?? board.availableDrivers[0]?.id ?? "")
  const dispatch = useBookingAction(() => api("/trips/dispatch", { method: "POST", body: { bookingId: job.id, vehicleId, driverId } }))

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <Link to={`${basePath}/bookings/${job.id}`} className="num font-medium hover:underline">
          {job.reference}
        </Link>
        <p className="flex items-center gap-1.5 text-sm">
          {job.pickupLocation.city} <ArrowRight className="size-3 text-muted-foreground" /> {job.dropoffLocation.city}
          <span className="num ml-2 text-muted-foreground">{formatMoney(job.agreedPrice, job.currencyCode)}</span>
        </p>
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <CalendarClock className="size-3" /> {job.scheduledFor ? formatDateTime(job.scheduledFor) : "As soon as possible"}
          {job.vehicleCategory && ` · needs ${job.vehicleCategory.name}`}
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select value={vehicleId} onValueChange={setVehicleId} disabled={!suitable.length}>
          <SelectTrigger className="sm:w-56" aria-label={`Vehicle for ${job.reference}`}>
            <SelectValue placeholder={suitable.length ? "Vehicle" : "No suitable vehicle free"} />
          </SelectTrigger>
          <SelectContent>
            {suitable.map((v) => (
              <SelectItem key={v.id} value={v.id}>
                {v.registrationNumber} · {formatKg(v.capacityKg)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={driverId} onValueChange={setDriverId} disabled={!board.availableDrivers.length}>
          <SelectTrigger className="sm:w-48" aria-label={`Driver for ${job.reference}`}>
            <SelectValue placeholder={board.availableDrivers.length ? "Driver" : "No driver available"} />
          </SelectTrigger>
          <SelectContent>
            {board.availableDrivers.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.user.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          disabled={!vehicleId || !driverId || dispatch.isPending}
          onClick={() => dispatch.mutate(undefined, { onSuccess: () => toast.success(`${job.reference} dispatched`, { description: "The driver and customer were notified." }), onError: (e) => toast.error(errorMessage(e)) })}
        >
          {dispatch.isPending ? <Loader2 className="animate-spin" /> : <Truck />}
          Dispatch
        </Button>
      </div>
    </div>
  )
}

/** Won bookings waiting for a vehicle and driver, and every trip this business runs. */
export function DispatchPage({ basePath }: { basePath: string }) {
  const navigate = useNavigate()
  const q = useDispatchBoard()
  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const board = q.data

  return (
    <div className="space-y-6">
      <PageHeader title="Dispatch and trips" description="Assign a vehicle and driver to jobs you've won, then follow each trip." />
      <FleetLiveMap />
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>Waiting for dispatch</CardTitle>
          <CardDescription>Paid jobs. Only verified, available vehicles and drivers can be dispatched.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {board.awaitingDispatch.length === 0 ? (
            <EmptyState icon={Truck} title="Nothing to dispatch" description="Jobs appear here once a customer has accepted your quotation and paid." />
          ) : (
            board.awaitingDispatch.map((job) => <DispatchRow key={job.id} job={job} board={board} basePath={basePath} />)
          )}
        </CardContent>
      </Card>
      {board.awaitingPayment.length > 0 && (
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>Won, waiting for the customer's payment</CardTitle>
            <CardDescription>You can dispatch as soon as the payment is confirmed. You'll get a notification.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {board.awaitingPayment.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-2 py-2">
                  <Link to={`${basePath}/bookings/${b.id}`} className="num font-medium hover:underline">
                    {b.reference}
                  </Link>
                  <span className="text-muted-foreground">
                    {b.pickupLocation.city} → {b.dropoffLocation.city}
                  </span>
                  <span className="num">{formatMoney(b.agreedPrice, b.currencyCode)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>Trips</CardTitle>
          <CardDescription>Drivers update progress from the driver app.</CardDescription>
        </CardHeader>
        <CardContent className={board.trips.length ? "px-0" : undefined}>
          {board.trips.length === 0 ? (
            <EmptyState icon={Route} title="No trips yet" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">Booking</TableHead>
                  <TableHead className="hidden md:table-cell">Route</TableHead>
                  <TableHead>Vehicle</TableHead>
                  <TableHead className="hidden lg:table-cell">Driver</TableHead>
                  <TableHead className="pr-4">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {board.trips.map((t) => (
                  <TableRow key={t.id} className="cursor-pointer" onClick={() => navigate(`${basePath}/bookings/${t.booking.id}`)}>
                    <TableCell className="num pl-4 font-medium">{t.booking.reference}</TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">
                      {t.booking.pickupLocation.city} → {t.booking.dropoffLocation.city}
                    </TableCell>
                    <TableCell className="num">{t.vehicle.registrationNumber}</TableCell>
                    <TableCell className="hidden lg:table-cell">{t.driver.user.fullName}</TableCell>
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
    </div>
  )
}
