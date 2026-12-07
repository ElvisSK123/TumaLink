import { useEffect } from "react"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import type { Vehicle } from "@/types/domain"
import { useReference } from "@/lib/api/hooks"
import { handleFormError } from "@/lib/api/errors"
import { formatInt } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Field } from "@/components/shared/field"
import { DatePicker } from "@/components/shared/date-picker"
import { useSaveVehicle } from "./fleet-api"

const year = new Date().getFullYear()
const optional = z.string().trim().optional()

const schema = z.object({
  categoryId: z.string().min(1, "Choose a vehicle type"),
  registrationNumber: z.string().trim().min(4, "Enter the plate number").max(15).regex(/^[A-Za-z0-9 -]+$/, "Letters, digits and spaces only"),
  make: z.string().trim().min(2, "Enter the make"),
  model: z.string().trim().min(1, "Enter the model"),
  manufactureYear: z.coerce.number<string>().int().min(1970, "Too old").max(year + 1, "Check the year"),
  capacityKg: z.coerce.number<string>().int().min(100, "Enter the load capacity in kg"),
  insuranceProvider: optional,
  insurancePolicyNumber: optional,
  insuranceExpiresAt: optional,
  transportAuthorization: optional,
  authorizationExpiresAt: optional,
})
type FormIn = z.input<typeof schema>
type FormOut = z.output<typeof schema>

const toDateInput = (iso: string | null) => (iso ? iso.slice(0, 10) : "")
const orNull = (v?: string) => (v ? v : null)

export function VehicleFormDialog({ open, onOpenChange, vehicle }: { open: boolean; onOpenChange: (o: boolean) => void; vehicle?: Vehicle | null }) {
  const { data: ref } = useReference()
  const save = useSaveVehicle()
  const form = useForm<FormIn, unknown, FormOut>({ resolver: zodResolver(schema) })
  const { errors, isSubmitting } = form.formState
  const categories = ref?.vehicleCategories ?? []
  const selected = categories.find((c) => c.id === form.watch("categoryId"))

  useEffect(() => {
    if (!open) return
    form.reset(
      vehicle
        ? {
            categoryId: vehicle.category.id,
            registrationNumber: vehicle.registrationNumber,
            make: vehicle.make,
            model: vehicle.model,
            manufactureYear: String(vehicle.manufactureYear),
            capacityKg: String(vehicle.capacityKg),
            insuranceProvider: vehicle.insuranceProvider ?? "",
            insurancePolicyNumber: vehicle.insurancePolicyNumber ?? "",
            insuranceExpiresAt: toDateInput(vehicle.insuranceExpiresAt),
            transportAuthorization: vehicle.transportAuthorization ?? "",
            authorizationExpiresAt: toDateInput(vehicle.authorizationExpiresAt),
          }
        : { categoryId: "", registrationNumber: "", make: "", model: "", manufactureYear: "", capacityKg: "" },
    )
  }, [open, vehicle, form])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{vehicle ? `Edit ${vehicle.registrationNumber}` : "Register a vehicle"}</DialogTitle>
          <DialogDescription>
            {vehicle ? "Changing the plate, type, capacity or papers sends the vehicle back for verification." : "New vehicles are checked by TumaLink before they can be booked."}
          </DialogDescription>
        </DialogHeader>
        <form
          id="vehicle-form"
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit(async (v) => {
            try {
              await save.mutateAsync({
                id: vehicle?.id,
                input: {
                  ...v,
                  insuranceProvider: orNull(v.insuranceProvider),
                  insurancePolicyNumber: orNull(v.insurancePolicyNumber),
                  insuranceExpiresAt: orNull(v.insuranceExpiresAt),
                  transportAuthorization: orNull(v.transportAuthorization),
                  authorizationExpiresAt: orNull(v.authorizationExpiresAt),
                },
              })
              toast.success(vehicle ? "Vehicle updated" : "Vehicle registered", { description: vehicle ? undefined : "It's now waiting for verification." })
              onOpenChange(false)
            } catch (err) {
              handleFormError(err, form.setError)
            }
          })}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Vehicle type" error={errors.categoryId?.message} className="sm:col-span-2" hint={selected ? `${formatInt(selected.minCapacityKg)}–${formatInt(selected.maxCapacityKg)} kg · ${selected.description ?? ""}` : undefined}>
              {(control) => (
              <Controller
                control={form.control}
                name="categoryId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full" {...control}>
                      <SelectValue placeholder="Choose a type" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              )}
            </Field>
            <Field label="Plate number" error={errors.registrationNumber?.message}>
              <Input placeholder="RAD 123 A" className="uppercase" {...form.register("registrationNumber")} />
            </Field>
            <Field label="Load capacity (kg)" error={errors.capacityKg?.message}>
              <Input type="number" inputMode="numeric" min={100} {...form.register("capacityKg")} />
            </Field>
            <Field label="Make" error={errors.make?.message}>
              <Input placeholder="e.g. Sinotruk" {...form.register("make")} />
            </Field>
            <Field label="Model" error={errors.model?.message}>
              <Input placeholder="e.g. Howo" {...form.register("model")} />
            </Field>
            <Field label="Year of manufacture" error={errors.manufactureYear?.message}>
              <Input type="number" inputMode="numeric" {...form.register("manufactureYear")} />
            </Field>
          </div>
          <Separator />
          <p className="text-sm font-medium">Insurance and authorization</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Insurer" error={errors.insuranceProvider?.message}>
              <Input {...form.register("insuranceProvider")} />
            </Field>
            <Field label="Policy number" error={errors.insurancePolicyNumber?.message}>
              <Input {...form.register("insurancePolicyNumber")} />
            </Field>
            <Field label="Insurance expires" error={errors.insuranceExpiresAt?.message}>
                {(p) => <Controller control={form.control} name="insuranceExpiresAt" render={({ field }) => <DatePicker {...p} value={field.value} onChange={field.onChange} yearsAhead={5} clearable />} />}
            </Field>
            <Field label="Transport authorization no." error={errors.transportAuthorization?.message}>
              <Input {...form.register("transportAuthorization")} />
            </Field>
            <Field label="Authorization expires" error={errors.authorizationExpiresAt?.message}>
                {(p) => <Controller control={form.control} name="authorizationExpiresAt" render={({ field }) => <DatePicker {...p} value={field.value} onChange={field.onChange} yearsAhead={5} clearable />} />}
            </Field>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="vehicle-form" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />}
            {vehicle ? "Save changes" : "Register vehicle"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
