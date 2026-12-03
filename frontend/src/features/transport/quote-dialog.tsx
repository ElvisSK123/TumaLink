import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api/client"
import { handleFormError } from "@/lib/api/errors"
import { useBookingAction } from "@/features/bookings/bookings-api"
import { useVehicles } from "@/features/fleet/fleet-api"
import { formatKg } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Field } from "@/components/shared/field"

const schema = z.object({
  amount: z.string().trim().regex(/^\d{1,15}$/, "Enter the price in RWF, e.g. 250000").refine((v) => Number(v) > 0, "Enter a price above zero"),
  validDays: z.string(),
  vehicleId: z.string(),
  message: z.string().trim().max(500),
  isReturnLoad: z.boolean(),
})
type Values = z.infer<typeof schema>

export function QuoteDialog({ booking, open, onOpenChange }: { booking: { id: string; reference: string; vehicleCategoryName?: string | null } | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const vehicles = useVehicles()
  const send = useBookingAction((body: object) => api("/quotations", { method: "POST", body }))
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { amount: "", validDays: "3", vehicleId: "none", message: "", isReturnLoad: false } })
  const { errors, isSubmitting } = form.formState
  const verified = (vehicles.data?.items ?? []).filter((v) => v.verificationStatus === "VERIFIED" && v.availability !== "INACTIVE")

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
          <DialogTitle>Quote on {booking?.reference}</DialogTitle>
          <DialogDescription>The customer sees your price, business name and message. Their contact details are shared once they accept.</DialogDescription>
        </DialogHeader>
        <form
          id="quote-form"
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit(async (v) => {
            if (!booking) return
            try {
              await send.mutateAsync({
                bookingId: booking.id,
                amount: v.amount,
                validUntil: new Date(Date.now() + Number(v.validDays) * 86_400_000).toISOString(),
                vehicleId: v.vehicleId === "none" ? undefined : v.vehicleId,
                message: v.message || undefined,
                isReturnLoad: v.isReturnLoad,
              })
              toast.success("Quotation sent", { description: "You'll be notified when the customer decides." })
              form.reset()
              onOpenChange(false)
            } catch (err) {
              handleFormError(err, form.setError)
            }
          })}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Your price (RWF)" error={errors.amount?.message} hint="Transport only, all costs included">
              <Input inputMode="numeric" placeholder="250000" {...form.register("amount")} />
            </Field>
            <Field label="Offer valid for">
              {(control) => (
                <Controller
                  control={form.control}
                  name="validDays"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger className="w-full" {...control}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["1", "2", "3", "7", "14"].map((d) => (
                          <SelectItem key={d} value={d}>
                            {d} day{d === "1" ? "" : "s"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              )}
            </Field>
          </div>
          <Field label="Vehicle (optional)" hint={booking?.vehicleCategoryName ? `Customer asked for: ${booking.vehicleCategoryName}` : undefined} error={errors.vehicleId?.message}>
            {(control) => (
              <Controller
                control={form.control}
                name="vehicleId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full" {...control}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Decide later</SelectItem>
                      {verified.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.registrationNumber} · {v.category.name} · {formatKg(v.capacityKg)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            )}
          </Field>
          <Field label="Message (optional)" error={errors.message?.message}>
            <Textarea rows={2} placeholder="e.g. Can load tomorrow at 7am" {...form.register("message")} />
          </Field>
          <div className="flex items-start gap-2">
            <Controller control={form.control} name="isReturnLoad" render={({ field }) => <Checkbox id="return-load" className="mt-0.5" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />} />
            <Label htmlFor="return-load" className="leading-snug font-normal">
              This is a return trip (my truck is heading back this way anyway)
            </Label>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="quote-form" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />}
            Send quotation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
