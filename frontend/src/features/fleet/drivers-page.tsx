import { useState } from "react"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Check, Copy, KeyRound, Loader2, UserMinus, UserPlus, UsersRound } from "lucide-react"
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
import { DatePicker } from "@/components/shared/date-picker"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { DriverStatusBadge, VerificationBadge } from "@/components/shared/status-badge"
import { useAddDriver, useCompanyDrivers, useLinkDriver, useReissueSetupLink, useUnlinkDriver, type SetupLink } from "./fleet-api"

const phone = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, "Use international format, e.g. +250788123456")
const newDriverSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the driver's full name"),
  email: z.string().trim().email("Enter the driver's email address"),
  phone,
  licenceNumber: z.string().trim().min(4, "Enter the licence number"),
  licenceCategories: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{1,3}(\s*,\s*[A-Za-z0-9]{1,3})*$/, "e.g. C, CE"),
  licenceExpiresAt: z.string().refine((v) => !!v && new Date(v) > new Date(), "Enter a future expiry date"),
})
const linkSchema = z.object({ email: z.string().trim().email("Enter the driver's email address") })

/** Shows the one-time set-password link for a driver, with a copy button. */
function SetupLinkView({ name, link, onDone }: { name: string; link: SetupLink; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <>
      <DialogHeader>
        <DialogTitle>Send this link to {name}</DialogTitle>
        <DialogDescription>
          They open it on their phone to choose a password, then sign in with their email. The link works once and expires on {formatDate(link.expiresAt)}. Send
          it by SMS or WhatsApp.
        </DialogDescription>
      </DialogHeader>
      <div className="flex gap-2">
        <Input readOnly value={link.url} aria-label="Set-password link" onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(link.url)
            setCopied(true)
            toast.success("Link copied")
          }}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Only share it with the driver: whoever opens it first can set the password. If it's lost, get a new link from this page.
      </p>
      <DialogFooter>
        <Button onClick={onDone}>Done</Button>
      </DialogFooter>
    </>
  )
}

function AddDriverDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const add = useAddDriver()
  const linkExisting = useLinkDriver()
  const [mode, setMode] = useState<"new" | "existing">("new")
  const [result, setResult] = useState<{ name: string; link: SetupLink } | null>(null)
  const form = useForm<z.infer<typeof newDriverSchema>>({
    resolver: zodResolver(newDriverSchema),
    defaultValues: { fullName: "", email: "", phone: "+250", licenceNumber: "", licenceCategories: "", licenceExpiresAt: "" },
  })
  const existing = useForm<z.infer<typeof linkSchema>>({ resolver: zodResolver(linkSchema), defaultValues: { email: "" } })
  const close = () => {
    form.reset()
    existing.reset()
    setMode("new")
    setResult(null)
    onOpenChange(false)
  }
  const errors = form.formState.errors

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-lg">
        {result ? (
          <SetupLinkView name={result.name} link={result.link} onDone={close} />
        ) : mode === "new" ? (
          <>
            <DialogHeader>
              <DialogTitle>Add a driver</DialogTitle>
              <DialogDescription>
                We'll create their TumaLink driver account and give you a link to send them, so they can choose their own password. TumaLink checks the licence
                before they can be assigned.
              </DialogDescription>
            </DialogHeader>
            <form
              id="add-driver"
              noValidate
              className="grid gap-4 sm:grid-cols-2"
              onSubmit={form.handleSubmit(async (v) => {
                try {
                  const res = await add.mutateAsync({
                    ...v,
                    licenceCategories: v.licenceCategories
                      .split(",")
                      .map((c) => c.trim().toUpperCase())
                      .filter(Boolean),
                    licenceExpiresAt: v.licenceExpiresAt,
                  })
                  setResult({ name: v.fullName.split(" ")[0], link: res.setupLink })
                } catch (err) {
                  handleFormError(err, form.setError)
                }
              })}
            >
              <Field label="Full name" error={errors.fullName?.message} className="sm:col-span-2">
                <Input autoComplete="off" {...form.register("fullName")} />
              </Field>
              <Field label="Email" error={errors.email?.message} hint="They sign in with this">
                <Input type="email" autoComplete="off" {...form.register("email")} />
              </Field>
              <Field label="Mobile number" error={errors.phone?.message}>
                <Input type="tel" autoComplete="off" {...form.register("phone")} />
              </Field>
              <Field label="Licence number" error={errors.licenceNumber?.message}>
                <Input autoComplete="off" {...form.register("licenceNumber")} />
              </Field>
              <Field label="Licence categories" error={errors.licenceCategories?.message} hint="e.g. C, CE">
                <Input autoComplete="off" {...form.register("licenceCategories")} />
              </Field>
              <Field label="Licence expires" error={errors.licenceExpiresAt?.message}>
                {(p) => <Controller control={form.control} name="licenceExpiresAt" render={({ field }) => <DatePicker {...p} value={field.value} onChange={field.onChange} min="tomorrow" yearsAhead={10} />} />}
              </Field>
            </form>
            <DialogFooter className="sm:justify-between">
              <Button variant="link" className="h-auto px-0" onClick={() => setMode("existing")}>
                They already have a driver account
              </Button>
              <div className="flex gap-2">
                <Button variant="outline" onClick={close}>
                  Cancel
                </Button>
                <Button type="submit" form="add-driver" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting && <Loader2 className="animate-spin" />}
                  Add driver
                </Button>
              </div>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Add a driver with an account</DialogTitle>
              <DialogDescription>
                For a driver who already has a TumaLink driver account and isn't working with another company. Enter the email they sign in with.
              </DialogDescription>
            </DialogHeader>
            <form
              id="link-driver"
              noValidate
              onSubmit={existing.handleSubmit(async ({ email }) => {
                try {
                  await linkExisting.mutateAsync(email)
                  toast.success("Driver added", { description: "They've been notified." })
                  close()
                } catch (err) {
                  handleFormError(err, existing.setError)
                }
              })}
            >
              <Field label="Driver's email" error={existing.formState.errors.email?.message}>
                <Input type="email" autoComplete="off" {...existing.register("email")} />
              </Field>
            </form>
            <DialogFooter className="sm:justify-between">
              <Button variant="link" className="h-auto px-0" onClick={() => setMode("new")}>
                Add a new driver instead
              </Button>
              <div className="flex gap-2">
                <Button variant="outline" onClick={close}>
                  Cancel
                </Button>
                <Button type="submit" form="link-driver" disabled={existing.formState.isSubmitting}>
                  {existing.formState.isSubmitting && <Loader2 className="animate-spin" />}
                  Add driver
                </Button>
              </div>
            </DialogFooter>
          </>
        )}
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
  const reissue = useReissueSetupLink()
  const [newLink, setNewLink] = useState<{ name: string; link: SetupLink } | null>(null)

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
          description="Add each driver with their licence details. You'll get a link to send them so they can set their password and use the driver app."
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
                <TableHead className="w-20 pr-4">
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
                  <TableCell className="num hidden lg:table-cell">
                    {d.assignedVehicle?.registrationNumber ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <VerificationBadge status={d.verificationStatus} />
                      {d.verificationStatus === "VERIFIED" && <DriverStatusBadge status={d.status} />}
                      {d.user.passwordSetupRequired && <span className="text-xs text-muted-foreground">Hasn't set a password yet</span>}
                    </div>
                  </TableCell>
                  <TableCell className="pr-4">
                    <div className="flex justify-end gap-0.5">
                      {d.user.passwordSetupRequired && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`New set-password link for ${d.user.fullName}`}
                          title="New set-password link"
                          disabled={reissue.isPending}
                          onClick={() =>
                            reissue.mutate(d.id, {
                              onSuccess: (r) => setNewLink({ name: d.user.fullName.split(" ")[0], link: r.setupLink }),
                              onError: (e) => toast.error(errorMessage(e)),
                            })
                          }
                        >
                          <KeyRound />
                        </Button>
                      )}
                      {d.user.id !== user?.id && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${d.user.fullName}`}
                          disabled={d.status === "ON_TRIP"}
                          onClick={() => setRemoving(d)}
                        >
                          <UserMinus />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <AddDriverDialog open={linkOpen} onOpenChange={setLinkOpen} />
      <Dialog open={!!newLink} onOpenChange={(o) => !o && setNewLink(null)}>
        <DialogContent className="sm:max-w-lg">
          {newLink && <SetupLinkView name={newLink.name} link={newLink.link} onDone={() => setNewLink(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove {removing?.user.fullName}?</DialogTitle>
            <DialogDescription>
              They'll no longer be able to drive your vehicles, and any vehicle assigned to them will be left without a driver. Their TumaLink account stays.
            </DialogDescription>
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
