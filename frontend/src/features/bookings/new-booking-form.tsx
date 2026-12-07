import { useEffect } from "react"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import { HardHat, Loader2, Sofa, Truck } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api/client"
import { handleFormError } from "@/lib/api/errors"
import { useReference } from "@/lib/api/hooks"
import { formatKg, formatMoney, unitLabel } from "@/lib/format"
import type { MaterialUnit } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Field } from "@/components/shared/field"
import { DatePicker, TimePicker } from "@/components/shared/date-picker"
import { AddressSearch } from "@/components/maps/address-search"
import { RoutePreview } from "@/components/maps/route-preview"
import type { PlaceResult } from "@/lib/maps"
import { cn } from "@/lib/utils"

interface Offer {
  id: string
  unit: MaterialUnit
  pricePerUnit: string
  currencyCode: string
  minimumOrder: string
  sourceSite: string | null
  company: { legalName: string; tradingName: string | null; address: { city: string | null } | null }
}

const DIVISIONS = [
  { value: "FREIGHT" as const, title: "Freight & cargo", text: "Commercial goods across Rwanda and the region", icon: Truck },
  { value: "MATERIALS" as const, title: "Construction materials", text: "Sand, gravel, stones, soil, tipper hire", icon: HardHat },
  { value: "MOVING" as const, title: "Home & office moving", text: "Furniture, appliances, house moves", icon: Sofa },
]

const phone = z.union([z.literal(""), z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use international format, e.g. +250788123456")])

const schema = z
  .object({
    division: z.enum(["FREIGHT", "MATERIALS", "MOVING"]),
    serviceKey: z.string().min(1, "Choose a service"),
    pickupAddress: z.string().trim(),
    pickupCity: z.string().trim(),
    pickupDistrict: z.string(),
    pickupLat: z.string(),
    pickupLng: z.string(),
    pickupPlaceId: z.string(),
    dropoffAddress: z.string().trim().min(3, "Enter the street, building or landmark"),
    dropoffCity: z.string().trim().min(2, "Enter the city or district"),
    dropoffCountry: z.string(),
    dropoffDistrict: z.string(),
    dropoffLat: z.string(),
    dropoffLng: z.string(),
    dropoffPlaceId: z.string(),
    date: z.string(),
    time: z.string(),
    notes: z.string().trim().max(1000),
    pickupPhone: phone,
    dropoffPhone: phone,
    cargoDescription: z.string().trim().max(1000),
    weightKg: z.string(),
    loadType: z.enum(["FULL_TRUCKLOAD", "PARTIAL_TRUCKLOAD"]),
    vehicleCategoryId: z.string(),
    loadingHelpers: z.string(),
    materialId: z.string(),
    offerId: z.string(),
    quantity: z.string(),
    unit: z.enum(["CUBIC_METRE", "TONNE", "TRUCKLOAD"]),
  })
  .superRefine((v, ctx) => {
    const need = (path: string, message: string, ok: boolean) => !ok && ctx.addIssue({ code: "custom", path: [path], message })
    const usesOffer = v.division === "MATERIALS" && v.offerId && v.offerId !== "own"
    if (!usesOffer) {
      need("pickupAddress", "Enter the street, building or landmark", v.pickupAddress.length >= 3)
      need("pickupCity", "Enter the city or district", v.pickupCity.length >= 2)
    }
    if (v.date) need("date", "Choose today or a later date", new Date(`${v.date}T${v.time || "23:59"}`) > new Date())
    if (v.division !== "MATERIALS") {
      need("cargoDescription", v.division === "MOVING" ? "List the main items" : "Describe the cargo", v.cargoDescription.length >= 3)
      need("vehicleCategoryId", "Choose a vehicle type", !!v.vehicleCategoryId)
    }
    if (v.division === "FREIGHT") need("weightKg", "Enter the weight in kg", Number(v.weightKg) >= 1 && Number(v.weightKg) <= 60_000)
    if (v.division === "MATERIALS" && v.serviceKey === "MATERIALS_DELIVERY") {
      need("materialId", "Choose a material", !!v.materialId)
      need("offerId", "Choose a supplier, or that you'll arrange the material", !!v.offerId)
    }
    if (v.division === "MATERIALS" && v.materialId) need("quantity", "Enter the quantity", Number(v.quantity) > 0)
  })
type Values = z.infer<typeof schema>

const defaults: Values = {
  division: "FREIGHT", serviceKey: "", pickupAddress: "", pickupCity: "", pickupDistrict: "", pickupLat: "", pickupLng: "", pickupPlaceId: "",
  dropoffAddress: "", dropoffCity: "", dropoffCountry: "RW", dropoffDistrict: "", dropoffLat: "", dropoffLng: "", dropoffPlaceId: "",
  date: "", time: "08:00", notes: "", pickupPhone: "", dropoffPhone: "", cargoDescription: "", weightKg: "", loadType: "FULL_TRUCKLOAD",
  vehicleCategoryId: "", loadingHelpers: "0", materialId: "", offerId: "", quantity: "", unit: "CUBIC_METRE",
}

// Server paths → form fields, so API validation errors land on the right input.
const serverField: Record<string, keyof Values> = {
  "pickup.addressLine": "pickupAddress", "pickup.city": "pickupCity", "dropoff.addressLine": "dropoffAddress", "dropoff.city": "dropoffCity",
  scheduledFor: "date", pickupContactPhone: "pickupPhone", dropoffContactPhone: "dropoffPhone",
}

const coords = (district: string, lat: string, lng: string, placeId: string) => ({
  ...(district ? { district } : {}),
  ...(lat && lng ? { latitude: Number(lat), longitude: Number(lng), placeId: placeId || undefined } : {}),
})

export function NewBookingForm({ detailPath }: { detailPath: (id: string) => string }) {
  const navigate = useNavigate()
  const { data: ref } = useReference()
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaults })
  const { errors, isSubmitting } = form.formState
  const division = form.watch("division")
  const serviceKey = form.watch("serviceKey")
  const materialId = form.watch("materialId")
  const offerId = form.watch("offerId")
  const quantity = form.watch("quantity")
  const pickupLat = form.watch("pickupLat")
  const pickupLng = form.watch("pickupLng")
  const dropoffLat = form.watch("dropoffLat")
  const dropoffLng = form.watch("dropoffLng")

  /** Fill an address from map search; coordinates stay only while the text is unchanged. */
  const applyPlace = (side: "pickup" | "dropoff", p: PlaceResult) => {
    const opts = { shouldDirty: true, shouldValidate: form.formState.isSubmitted }
    form.setValue(`${side}Address`, p.addressLine, opts)
    form.setValue(`${side}City`, p.city, opts)
    form.setValue(`${side}District`, p.district ?? "")
    form.setValue(`${side}Lat`, String(p.lat))
    form.setValue(`${side}Lng`, String(p.lng))
    form.setValue(`${side}PlaceId`, p.placeId)
    if (side === "dropoff" && p.countryCode !== "RW" && serviceKey === "FREIGHT_CROSS_BORDER") form.setValue("dropoffCountry", p.countryCode)
  }
  const clearPin = (side: "pickup" | "dropoff") => {
    if (form.getValues(`${side}Lat`)) {
      form.setValue(`${side}Lat`, "")
      form.setValue(`${side}Lng`, "")
      form.setValue(`${side}PlaceId`, "")
    }
  }

  const services = ref?.services.filter((s) => s.division === division) ?? []
  const categories = ref?.vehicleCategories.filter((c) => c.divisions.includes(division)) ?? []
  const countries = ref?.countries ?? []
  const crossBorder = serviceKey === "FREIGHT_CROSS_BORDER"

  const offers = useQuery({
    queryKey: ["material-offers", materialId],
    queryFn: () => api<{ items: Offer[] }>("/material-offers", { query: { materialId } }),
    enabled: division === "MATERIALS" && !!materialId,
  })
  const offer = offers.data?.items.find((o) => o.id === offerId)
  const usesOffer = division === "MATERIALS" && !!offer

  // Reset division-specific choices when the division changes.
  useEffect(() => {
    form.setValue("serviceKey", "")
    form.setValue("vehicleCategoryId", "")
    form.setValue("dropoffCountry", "RW")
  }, [division, form])
  useEffect(() => {
    if (!crossBorder) form.setValue("dropoffCountry", "RW")
  }, [crossBorder, form])
  useEffect(() => {
    form.setValue("offerId", "")
  }, [materialId, form])
  useEffect(() => {
    if (offer) form.setValue("unit", offer.unit)
  }, [offer, form])

  const submit = form.handleSubmit(async (v) => {
    const scheduledFor = v.date ? new Date(`${v.date}T${v.time || "08:00"}`).toISOString() : undefined
    const common = {
      division: v.division,
      serviceKey: v.serviceKey,
      dropoff: { addressLine: v.dropoffAddress, city: v.dropoffCity, countryCode: v.dropoffCountry, ...coords(v.dropoffDistrict, v.dropoffLat, v.dropoffLng, v.dropoffPlaceId) },
      scheduledFor,
      notes: v.notes || undefined,
      pickupContactPhone: v.pickupPhone || undefined,
      dropoffContactPhone: v.dropoffPhone || undefined,
    }
    const pickup = { addressLine: v.pickupAddress, city: v.pickupCity, countryCode: "RW", ...coords(v.pickupDistrict, v.pickupLat, v.pickupLng, v.pickupPlaceId) }
    const body =
      v.division === "FREIGHT"
        ? { ...common, pickup, cargoDescription: v.cargoDescription, weightKg: Number(v.weightKg), loadType: v.loadType, vehicleCategoryId: v.vehicleCategoryId }
        : v.division === "MOVING"
          ? { ...common, pickup, cargoDescription: v.cargoDescription, vehicleCategoryId: v.vehicleCategoryId, loadingHelpers: Number(v.loadingHelpers) }
          : {
              ...common,
              ...(usesOffer ? { supplierMaterialId: v.offerId } : { pickup }),
              ...(v.materialId && !usesOffer ? { materialId: v.materialId, unit: v.unit } : {}),
              ...(v.materialId ? { quantity: Number(v.quantity) } : {}),
              cargoDescription: v.cargoDescription || undefined,
            }
    try {
      const { booking } = await api<{ booking: { id: string; reference: string } }>("/bookings", { method: "POST", body })
      toast.success(`Booking ${booking.reference} created`, { description: "Transporters can now send you quotations." })
      navigate(detailPath(booking.id))
    } catch (err) {
      handleFormError(err, (path, error) => form.setError((serverField[path] ?? path) as keyof Values, error))
    }
  })

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">What do you need?</legend>
        <div className="grid gap-2 md:grid-cols-3">
          {DIVISIONS.map((d) => {
            const selected = division === d.value
            return (
              <label
                key={d.value}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-4 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                  selected ? "border-primary bg-info-soft" : "hover:bg-muted/50",
                )}
              >
                <input type="radio" value={d.value} className="sr-only" aria-label={`${d.title}: ${d.text}`} {...form.register("division")} />
                <d.icon className={cn("mt-0.5 size-5 shrink-0", selected ? "text-primary" : "text-muted-foreground")} />
                <span>
                  <span className="block font-medium">{d.title}</span>
                  <span className="block text-sm text-muted-foreground">{d.text}</span>
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>Service</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Service" error={errors.serviceKey?.message} hint={services.find((s) => s.key === serviceKey)?.description ?? undefined}>
            {(control) => (
              <Controller
                control={form.control}
                name="serviceKey"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full" {...control}>
                      <SelectValue placeholder="Choose a service" />
                    </SelectTrigger>
                    <SelectContent>
                      {services.map((s) => (
                        <SelectItem key={s.key} value={s.key}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            )}
          </Field>
          {division !== "MATERIALS" && (
            <Field label="Vehicle type" error={errors.vehicleCategoryId?.message} hint={(() => { const c = categories.find((x) => x.id === form.watch("vehicleCategoryId")); return c ? `Up to ${formatKg(c.maxCapacityKg)}` : undefined })()}>
              {(control) => (
                <Controller
                  control={form.control}
                  name="vehicleCategoryId"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger className="w-full" {...control}>
                        <SelectValue placeholder="Choose a vehicle" />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name} · up to {formatKg(c.maxCapacityKg)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              )}
            </Field>
          )}
        </CardContent>
      </Card>

      {division === "MATERIALS" && (
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>Material</CardTitle>
            <CardDescription>Order from a verified supplier, or just book the truck if you've arranged the material yourself.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={serviceKey === "MATERIALS_DELIVERY" ? "Material" : "Material (optional)"} error={errors.materialId?.message}>
                {(control) => (
                  <Controller
                    control={form.control}
                    name="materialId"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger className="w-full" {...control}>
                          <SelectValue placeholder="Choose a material" />
                        </SelectTrigger>
                        <SelectContent>
                          {ref?.materials.map((m) => (
                            <SelectItem key={m.id} value={m.id}>
                              {m.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                )}
              </Field>
              {materialId && (
                <>
                  <Field label="Quantity" error={errors.quantity?.message} hint={offer ? `Minimum ${Number(offer.minimumOrder)} ${unitLabel[offer.unit]}` : undefined}>
                    <Input type="number" inputMode="decimal" min={0} step="0.5" {...form.register("quantity")} />
                  </Field>
                  <Field label="Unit">
                    {(control) => (
                      <Controller
                        control={form.control}
                        name="unit"
                        render={({ field }) => (
                          <Select value={field.value} onValueChange={field.onChange} disabled={usesOffer}>
                            <SelectTrigger className="w-full" {...control}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="CUBIC_METRE">Cubic metres (m³)</SelectItem>
                              <SelectItem value="TONNE">Tonnes</SelectItem>
                              <SelectItem value="TRUCKLOAD">Truckloads</SelectItem>
                            </SelectContent>
                          </Select>
                        )}
                      />
                    )}
                  </Field>
                </>
              )}
            </div>
            {materialId && (
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Supplier</legend>
                {errors.offerId && <p className="mb-2 text-xs text-destructive">{errors.offerId.message}</p>}
                <div className="grid gap-2">
                  {offers.isPending && <p className="text-sm text-muted-foreground">Loading suppliers…</p>}
                  {offers.data?.items.map((o) => (
                    <label key={o.id} className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/50", offerId === o.id ? "border-primary bg-info-soft" : "hover:bg-muted/50")}>
                      <span className="flex items-center gap-3">
                        <input type="radio" value={o.id} className="accent-primary" aria-label={`${o.company.tradingName ?? o.company.legalName}, ${formatMoney(o.pricePerUnit, o.currencyCode)} per ${unitLabel[o.unit]}`} {...form.register("offerId")} />
                        <span>
                          <span className="block font-medium">{o.company.tradingName ?? o.company.legalName}</span>
                          <span className="block text-xs text-muted-foreground">{[o.sourceSite, o.company.address?.city].filter(Boolean).join(" · ")}</span>
                        </span>
                      </span>
                      <span className="num text-right text-sm">
                        <span className="font-medium">{formatMoney(o.pricePerUnit, o.currencyCode)}</span>
                        <span className="text-muted-foreground"> / {unitLabel[o.unit]}</span>
                      </span>
                    </label>
                  ))}
                  {offers.data && offers.data.items.length === 0 && <p className="text-sm text-muted-foreground">No verified supplier sells this material yet.</p>}
                  <label className={cn("flex cursor-pointer items-center gap-3 rounded-lg border p-3", offerId === "own" ? "border-primary bg-info-soft" : "hover:bg-muted/50")}>
                    <input type="radio" value="own" className="accent-primary" aria-label="I've arranged the material; just send a truck" {...form.register("offerId")} />
                    <span>
                      <span className="block font-medium">I've arranged the material</span>
                      <span className="block text-xs text-muted-foreground">Just send a truck to collect it from my pickup address</span>
                    </span>
                  </label>
                </div>
                {offer && Number(quantity) > 0 && (
                  <p className="mt-3 text-sm">
                    Material cost: <span className="num font-semibold">{formatMoney(Number(quantity) * Number(offer.pricePerUnit), offer.currencyCode)}</span>{" "}
                    <span className="text-muted-foreground">— transport is quoted separately by transporters.</span>
                  </p>
                )}
              </fieldset>
            )}
            <Field label="Anything else? (optional)" error={errors.cargoDescription?.message}>
              <Input placeholder="e.g. washed sand for plastering" {...form.register("cargoDescription")} />
            </Field>
          </CardContent>
        </Card>
      )}

      {division !== "MATERIALS" && (
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>{division === "MOVING" ? "Items" : "Cargo"}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label={division === "MOVING" ? "What are you moving?" : "What is the cargo?"} error={errors.cargoDescription?.message} className="sm:col-span-2" hint={division === "MOVING" ? "e.g. 3-bedroom house: 2 beds, sofa set, fridge, 15 boxes" : "e.g. 200 bags of cement"}>
              <Textarea rows={3} {...form.register("cargoDescription")} />
            </Field>
            {division === "FREIGHT" ? (
              <>
                <Field label="Total weight (kg)" error={errors.weightKg?.message}>
                  <Input type="number" inputMode="numeric" min={1} {...form.register("weightKg")} />
                </Field>
                <Field label="Load">
                  {(control) => (
                    <Controller
                      control={form.control}
                      name="loadType"
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger className="w-full" {...control}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="FULL_TRUCKLOAD">Full truck (only my cargo)</SelectItem>
                            <SelectItem value="PARTIAL_TRUCKLOAD">Shared truck (part load, cheaper)</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    />
                  )}
                </Field>
              </>
            ) : (
              <Field label="Loading helpers" hint="People to help carry and load">
                {(control) => (
                  <Controller
                    control={form.control}
                    name="loadingHelpers"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger className="w-full" {...control}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {["0", "1", "2", "3", "4", "6"].map((n) => (
                            <SelectItem key={n} value={n}>
                              {n === "0" ? "No helpers" : `${n} helper${n === "1" ? "" : "s"}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                )}
              </Field>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>Where and when</CardTitle>
          <CardDescription>Search and pin each address so transporters see the exact place, distance and driving time. You can also type it.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <div className="grid content-start gap-4">
            <p className="text-sm font-medium">Pickup</p>
            {usesOffer ? (
              <p className="rounded-md bg-muted/50 px-3 py-2 text-sm">
                From the supplier: {offer.company.tradingName ?? offer.company.legalName}
                {offer.sourceSite && `, ${offer.sourceSite}`}
              </p>
            ) : (
              <>
                <AddressSearch label="Find pickup on the map" allowCurrentLocation onPick={(p) => applyPlace("pickup", p)} picked={pickupLat ? form.watch("pickupAddress") : null} />
                <Field label="Street, building or landmark" error={errors.pickupAddress?.message}>
                  <Input {...form.register("pickupAddress", { onChange: () => clearPin("pickup") })} />
                </Field>
                <Field label="City or district" error={errors.pickupCity?.message}>
                  <Input {...form.register("pickupCity", { onChange: () => clearPin("pickup") })} />
                </Field>
                <Field label="Contact at pickup (optional)" error={errors.pickupPhone?.message}>
                  <Input type="tel" placeholder="+250…" {...form.register("pickupPhone")} />
                </Field>
              </>
            )}
          </div>
          <div className="grid content-start gap-4">
            <p className="text-sm font-medium">Delivery</p>
            <AddressSearch
              label="Find delivery on the map"
              countries={crossBorder ? countries.map((c) => c.code).filter((c) => c !== "RW") : ["RW"]}
              onPick={(p) => applyPlace("dropoff", p)}
              picked={dropoffLat ? form.watch("dropoffAddress") : null}
            />
            <Field label="Street, building or landmark" error={errors.dropoffAddress?.message}>
              <Input {...form.register("dropoffAddress", { onChange: () => clearPin("dropoff") })} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="City or district" error={errors.dropoffCity?.message}>
                <Input {...form.register("dropoffCity", { onChange: () => clearPin("dropoff") })} />
              </Field>
              {crossBorder && (
                <Field label="Country">
                  {(control) => (
                    <Controller
                      control={form.control}
                      name="dropoffCountry"
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger className="w-full" {...control}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {countries.filter((c) => c.code !== "RW").map((c) => (
                              <SelectItem key={c.code} value={c.code}>
                                {c.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  )}
                </Field>
              )}
            </div>
            <Field label="Contact at delivery (optional)" error={errors.dropoffPhone?.message}>
              <Input type="tel" placeholder="+250…" {...form.register("dropoffPhone")} />
            </Field>
          </div>
          <div className="md:col-span-2">
            <RoutePreview
              from={!usesOffer && pickupLat && pickupLng ? { lat: Number(pickupLat), lng: Number(pickupLng), label: form.watch("pickupAddress") } : null}
              to={dropoffLat && dropoffLng ? { lat: Number(dropoffLat), lng: Number(dropoffLng), label: form.watch("dropoffAddress") } : null}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 md:col-span-2">
            <Field label="Date" error={errors.date?.message}>
                {(p) => <Controller control={form.control} name="date" render={({ field }) => <DatePicker {...p} value={field.value} onChange={field.onChange} min="today" clearable />} />}
            </Field>
            <Field label="Time">
              {(p) => <Controller control={form.control} name="time" render={({ field }) => <TimePicker {...p} value={field.value} onChange={field.onChange} />} />}
            </Field>
          </div>
          <Field label="Notes for the transporter (optional)" className="md:col-span-2">
            <Textarea rows={2} placeholder="Access, floor number, loading bay…" {...form.register("notes")} />
          </Field>
        </CardContent>
      </Card>

      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" disabled={isSubmitting} className="px-5">
          {isSubmitting && <Loader2 className="animate-spin" />}
          Request quotations
        </Button>
        <Label className="font-normal text-muted-foreground">Free to request. You only commit when you accept a quotation.</Label>
      </div>
    </form>
  )
}

