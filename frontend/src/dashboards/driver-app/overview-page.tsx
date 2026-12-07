import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Building2, IdCard, Loader2, PackageCheck, Route, Truck } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/auth/auth-provider"
import { api } from "@/lib/api/client"
import { errorMessage, handleFormError } from "@/lib/api/errors"
import { formatDate, formatInt, formatKg, placeLabel } from "@/lib/format"
import type { BookingSummary, DriverStatus, TripStatus, VerificationStatus } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { EmptyState } from "@/components/shared/empty-state"
import { Field } from "@/components/shared/field"
import { DatePicker } from "@/components/shared/date-picker"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { StatCard, StatGrid } from "@/components/shared/stat-card"
import { DriverStatusBadge, TripStatusBadge, VerificationBadge } from "@/components/shared/status-badge"
import { VerificationNotice } from "@/components/shared/verification-notice"
import { TripCard } from "./trip-card"
import { DocumentsPanel } from "@/features/documents/documents-panel"
import { useDriverTrips } from "./trips-page"

interface DriverDashboard {
  driver: {
    id: string
    status: DriverStatus
    verificationStatus: VerificationStatus
    verificationNote: string | null
    licenceNumber: string
    licenceCategories: string[]
    licenceExpiresAt: string
    company: { id: string; legalName: string; tradingName: string | null; phone: string } | null
    assignedVehicle: { id: string; registrationNumber: string; make: string; model: string; capacityKg: number; category: { name: string } } | null
  }
  currentTrip: { id: string; status: TripStatus; vehicle: { registrationNumber: string }; booking: BookingSummary } | null
  recentTrips: { id: string; status: TripStatus; deliveredAt: string | null; createdAt: string; booking: BookingSummary }[]
  deliveries: { total: number; thisMonth: number }
}

const licenceSchema = z.object({
  licenceNumber: z.string().trim().min(4, "Enter your licence number"),
  licenceCategories: z.string().trim().regex(/^[A-Za-z0-9]{1,3}(\s*,\s*[A-Za-z0-9]{1,3})*$/, "e.g. C, CE"),
  licenceExpiresAt: z.string().refine((v) => !!v && new Date(v) > new Date(), "Enter a future date"),
})

function LicenceDialog({ open, onOpenChange, current }: { open: boolean; onOpenChange: (o: boolean) => void; current: DriverDashboard["driver"] }) {
  const qc = useQueryClient()
  const form = useForm<z.infer<typeof licenceSchema>>({
    resolver: zodResolver(licenceSchema),
    values: { licenceNumber: current.licenceNumber, licenceCategories: current.licenceCategories.join(", "), licenceExpiresAt: current.licenceExpiresAt.slice(0, 10) },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Update licence</DialogTitle>
          <DialogDescription>Updated details are checked again by TumaLink. You'll be off duty until they're approved.</DialogDescription>
        </DialogHeader>
        <form
          id="licence-form"
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit(async (v) => {
            try {
              await api("/drivers/me/licence", {
                method: "PATCH",
                body: { ...v, licenceCategories: v.licenceCategories.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean) },
              })
              await qc.invalidateQueries({ queryKey: ["dashboard", "driver"] })
              toast.success("Licence submitted for review")
              onOpenChange(false)
            } catch (err) {
              handleFormError(err, form.setError)
            }
          })}
        >
          <Field label="Licence number" error={form.formState.errors.licenceNumber?.message}>
            <Input {...form.register("licenceNumber")} />
          </Field>
          <Field label="Categories" error={form.formState.errors.licenceCategories?.message} hint="Comma separated, e.g. C, CE">
            <Input {...form.register("licenceCategories")} />
          </Field>
          <Field label="Expiry date" error={form.formState.errors.licenceExpiresAt?.message}>
                {(p) => <Controller control={form.control} name="licenceExpiresAt" render={({ field }) => <DatePicker {...p} value={field.value} onChange={field.onChange} min="tomorrow" yearsAhead={10} />} />}
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="licence-form" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting && <Loader2 className="animate-spin" />}
            Submit for review
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function DriverOverviewPage() {
  const { user, reload } = useAuth()
  const qc = useQueryClient()
  const [licenceOpen, setLicenceOpen] = useState(false)
  const q = useQuery({ queryKey: ["dashboard", "driver"], queryFn: () => api<DriverDashboard>("/dashboards/driver") })
  const trips = useDriverTrips()
  const activeTrip = trips.data?.items.find((t) => t.nextStatus)
  const setStatus = useMutation({
    mutationFn: (status: "AVAILABLE" | "OFF_DUTY") => api("/drivers/me/status", { method: "PATCH", body: { status } }),
    onSuccess: async (_d, status) => {
      await qc.invalidateQueries({ queryKey: ["dashboard", "driver"] })
      void reload()
      toast.success(status === "AVAILABLE" ? "You're available for trips" : "You're off duty")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const { driver, currentTrip, recentTrips, deliveries } = q.data
  const canToggle = driver.status !== "ON_TRIP" && driver.verificationStatus === "VERIFIED" && !!driver.company

  return (
    <div className="space-y-6">
      <PageHeader title={`Hello, ${user?.fullName.split(" ")[0]}`} description="Your availability, vehicle and trips." />
      <VerificationNotice status={driver.verificationStatus} subject="Your driver profile" note={driver.verificationNote} />

      <Card className="shadow-none">
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Switch
              id="availability"
              checked={driver.status === "AVAILABLE" || driver.status === "ON_TRIP"}
              disabled={!canToggle || setStatus.isPending}
              onCheckedChange={(on) => setStatus.mutate(on ? "AVAILABLE" : "OFF_DUTY")}
            />
            <div>
              <Label htmlFor="availability" className="text-base font-medium">
                Available for trips
              </Label>
              <p className="text-sm text-muted-foreground">
                {driver.status === "ON_TRIP"
                  ? "You're on a trip right now."
                  : !driver.company
                    ? "Ask a transport company or truck owner to add you with your email."
                    : driver.verificationStatus !== "VERIFIED"
                      ? "You can go available once your profile is verified."
                      : "Your company can assign you to trips while you're available."}
              </p>
            </div>
          </div>
          <DriverStatusBadge status={driver.status} />
        </CardContent>
      </Card>

      <StatGrid>
        <StatCard label="Deliveries this month" icon={PackageCheck} value={formatInt(deliveries.thisMonth)} />
        <StatCard label="All deliveries" icon={Route} value={formatInt(deliveries.total)} />
        <StatCard label="Company" icon={Building2} value={<span className="text-base">{driver.company ? (driver.company.tradingName ?? driver.company.legalName) : "Not linked"}</span>} hint={driver.company?.phone} />
        <StatCard
          label="Vehicle"
          icon={Truck}
          value={<span className="text-base">{driver.assignedVehicle?.registrationNumber ?? "None assigned"}</span>}
          hint={driver.assignedVehicle ? `${driver.assignedVehicle.category.name} · ${formatKg(driver.assignedVehicle.capacityKg)}` : undefined}
        />
      </StatGrid>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="shadow-none xl:col-span-2">
          <CardHeader>
            <CardTitle>Current trip</CardTitle>
          </CardHeader>
          <CardContent>
            {activeTrip ? (
              <TripCard trip={activeTrip} />
            ) : currentTrip ? (
              <p className="text-sm text-muted-foreground">Loading trip…</p>
            ) : (
              <EmptyState icon={Route} title="No trip assigned" description="When your company assigns you a trip, the pickup and delivery details appear here." />
            )}
            {recentTrips.length > 0 && (
              <ul className="mt-4 divide-y text-sm">
                {recentTrips.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="num">{t.booking.reference}</span>
                    <span className="hidden text-muted-foreground sm:inline">
                      {placeLabel(t.booking.pickupLocation)} → {placeLabel(t.booking.dropoffLocation)}
                    </span>
                    <TripStatusBadge status={t.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <IdCard className="size-4" /> Driving licence
            </CardTitle>
            <CardDescription>
              <VerificationBadge status={driver.verificationStatus} />
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 text-sm">
              <div>
                <dt className="text-muted-foreground">Number</dt>
                <dd className="num font-medium">{driver.licenceNumber}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Categories</dt>
                <dd className="font-medium">{driver.licenceCategories.join(", ")}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Expires</dt>
                <dd className="font-medium">{formatDate(driver.licenceExpiresAt)}</dd>
              </div>
            </dl>
            <Button variant="outline" size="sm" className="mt-4" disabled={driver.status === "ON_TRIP"} onClick={() => setLicenceOpen(true)}>
              Update licence
            </Button>
          </CardContent>
        </Card>
      </div>
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>Your papers</CardTitle>
          <CardDescription>A clear photo of your licence (both sides) and ID. TumaLink checks them before verifying you.</CardDescription>
        </CardHeader>
        <CardContent>
          <DocumentsPanel kind="driver" id={driver.id} types={["DRIVING_LICENCE", "NATIONAL_ID", "OTHER"]} required={["DRIVING_LICENCE"]} />
        </CardContent>
      </Card>
      <LicenceDialog open={licenceOpen} onOpenChange={setLicenceOpen} current={driver} />
    </div>
  )
}
