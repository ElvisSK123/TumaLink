import { useState } from "react"
import { FileText, MoreHorizontal, Pencil, Plus, Truck } from "lucide-react"
import { toast } from "sonner"
import type { Vehicle } from "@/types/domain"
import { errorMessage } from "@/lib/api/errors"
import { formatDate, formatKg } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { AvailabilityBadge, VerificationBadge } from "@/components/shared/status-badge"
import { useAssignDriver, useCompanyDrivers, useSetAvailability, useVehicles } from "./fleet-api"
import { VehicleFormDialog } from "./vehicle-form-dialog"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DocumentsPanel } from "@/features/documents/documents-panel"

const soon = (iso: string | null) => !!iso && new Date(iso).getTime() < Date.now() + 30 * 86_400_000

export function VehiclesPage({ title = "Vehicles", description }: { title?: string; description?: string }) {
  const vehicles = useVehicles()
  const drivers = useCompanyDrivers()
  const setAvailability = useSetAvailability()
  const assign = useAssignDriver()
  const [editing, setEditing] = useState<Vehicle | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [papersFor, setPapersFor] = useState<Vehicle | null>(null)

  const open = (v: Vehicle | null) => {
    setEditing(v)
    setFormOpen(true)
  }

  if (vehicles.isPending) return <PageSkeleton />
  if (vehicles.isError) return <QueryError error={vehicles.error} onRetry={() => vehicles.refetch()} />
  const items = vehicles.data.items
  const driverOptions = drivers.data?.items ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description ?? "Register trucks, keep papers up to date and choose who drives each one."}
        actions={
          <Button onClick={() => open(null)}>
            <Plus /> Register vehicle
          </Button>
        }
      />
      {items.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="No vehicles yet"
          description="Register your first truck. Once TumaLink verifies it, it can be offered on bookings."
          action={
            <Button onClick={() => open(null)}>
              <Plus /> Register vehicle
            </Button>
          }
        />
      ) : (
        <Card className="py-0 shadow-none">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Vehicle</TableHead>
                <TableHead className="hidden md:table-cell">Capacity</TableHead>
                <TableHead className="hidden lg:table-cell">Insurance</TableHead>
                <TableHead>Driver</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-10 pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="pl-4">
                    <p className="num font-medium">{v.registrationNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {v.category.name} · {v.make} {v.model} {v.manufactureYear}
                    </p>
                  </TableCell>
                  <TableCell className="num hidden md:table-cell">{formatKg(v.capacityKg)}</TableCell>
                  <TableCell className="hidden lg:table-cell">
                    {v.insuranceExpiresAt ? (
                      <span className={soon(v.insuranceExpiresAt) ? "font-medium text-warning" : "text-muted-foreground"}>Until {formatDate(v.insuranceExpiresAt)}</span>
                    ) : (
                      <span className="text-muted-foreground">Not provided</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Select
                      value={v.assignedDriver?.id ?? "none"}
                      disabled={v.availability === "ON_TRIP" || assign.isPending}
                      onValueChange={(value) =>
                        assign.mutate(
                          { id: v.id, driverId: value === "none" ? null : value },
                          { onSuccess: () => toast.success("Driver updated"), onError: (e) => toast.error(errorMessage(e)) },
                        )
                      }
                    >
                      <SelectTrigger size="sm" className="w-40" aria-label={`Driver for ${v.registrationNumber}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No driver</SelectItem>
                        {driverOptions.map((d) => (
                          <SelectItem key={d.id} value={d.id} disabled={d.verificationStatus !== "VERIFIED"}>
                            {d.user.fullName}
                            {d.verificationStatus !== "VERIFIED" && " (unverified)"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <VerificationBadge status={v.verificationStatus} />
                      {v.verificationStatus === "VERIFIED" && <AvailabilityBadge status={v.availability} />}
                      {v.verificationStatus === "REJECTED" && v.verificationNote && <p className="max-w-48 text-xs text-muted-foreground">{v.verificationNote}</p>}
                    </div>
                  </TableCell>
                  <TableCell className="pr-4">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${v.registrationNumber}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => open(v)}>
                          <Pencil /> Edit details
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setPapersFor(v)}>
                          <FileText /> Papers and photos
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Set availability</DropdownMenuLabel>
                        {(["AVAILABLE", "MAINTENANCE", "INACTIVE"] as const).map((a) => (
                          <DropdownMenuItem
                            key={a}
                            disabled={v.availability === a || v.availability === "ON_TRIP"}
                            onSelect={() =>
                              setAvailability.mutate(
                                { id: v.id, availability: a },
                                { onSuccess: () => toast.success("Availability updated"), onError: (e) => toast.error(errorMessage(e)) },
                              )
                            }
                          >
                            {a === "AVAILABLE" ? "Available" : a === "MAINTENANCE" ? "In maintenance" : "Inactive"}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <VehicleFormDialog open={formOpen} onOpenChange={setFormOpen} vehicle={editing} />
      <Dialog open={!!papersFor} onOpenChange={(o) => !o && setPapersFor(null)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Papers for {papersFor?.registrationNumber}</DialogTitle>
            <DialogDescription>TumaLink checks these before verifying the vehicle. Upload new copies when they're renewed.</DialogDescription>
          </DialogHeader>
          {papersFor && (
            <DocumentsPanel
              kind="vehicle"
              id={papersFor.id}
              types={["VEHICLE_REGISTRATION", "VEHICLE_INSURANCE", "TRANSPORT_AUTHORIZATION", "VEHICLE_PHOTO", "OTHER"]}
              required={["VEHICLE_REGISTRATION", "VEHICLE_INSURANCE"]}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
