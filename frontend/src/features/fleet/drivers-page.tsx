import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Loader2, UserMinus, UserPlus, UsersRound } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/auth/auth-provider"
import type { Driver } from "@/types/domain"
import { errorMessage, handleFormError } from "@/lib/api/errors"
import { formatDate } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/components/shared/empty-state"
import { Field } from "@/components/shared/field"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { DriverStatusBadge, VerificationBadge } from "@/components/shared/status-badge"
import { useCompanyDrivers, useLinkDriver, useUnlinkDriver } from "./fleet-api"

const linkSchema = z.object({ email: z.string().trim().email("Enter the driver's email address") })

function LinkDriverDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const link = useLinkDriver()
  const form = useForm<z.infer<typeof linkSchema>>({ resolver: zodResolver(linkSchema), defaultValues: { email: "" } })
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) form.reset()
        onOpenChange(o)
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a driver</DialogTitle>
          <DialogDescription>The driver needs their own TumaLink driver account. Enter the email they registered with.</DialogDescription>
        </DialogHeader>
        <form
          id="link-driver"
          noValidate
          onSubmit={form.handleSubmit(async ({ email }) => {
            try {
              await link.mutateAsync(email)
              toast.success("Driver added", { description: "They've been notified." })
              form.reset()
              onOpenChange(false)
            } catch (err) {
              handleFormError(err, form.setError)
            }
          })}
        >
          <Field label="Driver's email" error={form.formState.errors.email?.message}>
            <Input type="email" autoComplete="off" {...form.register("email")} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="link-driver" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting && <Loader2 className="animate-spin" />}
            Add driver
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function DriversPage() {
  const { user } = useAuth()
  const drivers = useCompanyDrivers()
  const unlink = useUnlinkDriver()
  const [linkOpen, setLinkOpen] = useState(false)
  const [removing, setRemoving] = useState<Driver | null>(null)

  if (drivers.isPending) return <PageSkeleton />
  if (drivers.isError) return <QueryError error={drivers.error} onRetry={() => drivers.refetch()} />
  const items = drivers.data.items

  return (
    <div className="space-y-6">
      <PageHeader
        title="Drivers"
        description="Drivers linked to your business. Only verified drivers can be assigned to a vehicle."
        actions={
          <Button onClick={() => setLinkOpen(true)}>
            <UserPlus /> Add driver
          </Button>
        }
      />
      {items.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title="No drivers yet"
          description="Ask your drivers to register on TumaLink as a driver, then add them here with their email."
          action={
            <Button onClick={() => setLinkOpen(true)}>
              <UserPlus /> Add driver
            </Button>
          }
        />
      ) : (
        <Card className="py-0 shadow-none">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Driver</TableHead>
                <TableHead className="hidden md:table-cell">Licence</TableHead>
                <TableHead className="hidden lg:table-cell">Vehicle</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-10 pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="pl-4">
                    <p className="font-medium">{d.user.fullName}</p>
                    <p className="text-xs text-muted-foreground">{d.user.phone ?? d.user.email}</p>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <p className="num">{d.licenceNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {d.licenceCategories.join(", ")} · until {formatDate(d.licenceExpiresAt)}
                    </p>
                  </TableCell>
                  <TableCell className="num hidden lg:table-cell">{d.assignedVehicle?.registrationNumber ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <VerificationBadge status={d.verificationStatus} />
                      {d.verificationStatus === "VERIFIED" && <DriverStatusBadge status={d.status} />}
                    </div>
                  </TableCell>
                  <TableCell className="pr-4">
                    {d.user.id !== user?.id && (
                      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${d.user.fullName}`} disabled={d.status === "ON_TRIP"} onClick={() => setRemoving(d)}>
                        <UserMinus />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <LinkDriverDialog open={linkOpen} onOpenChange={setLinkOpen} />
      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove {removing?.user.fullName}?</DialogTitle>
            <DialogDescription>They'll no longer be able to drive your vehicles, and any vehicle assigned to them will be left without a driver. Their TumaLink account stays.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={unlink.isPending}
              onClick={() =>
                removing &&
                unlink.mutate(removing.id, {
                  onSuccess: () => {
                    toast.success("Driver removed")
                    setRemoving(null)
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              Remove driver
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
