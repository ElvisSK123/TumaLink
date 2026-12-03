import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Loader2, Mountain, Pencil, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api/client"
import { errorMessage, handleFormError } from "@/lib/api/errors"
import { useReference } from "@/lib/api/hooks"
import { formatDate, formatMoney, unitLabel } from "@/lib/format"
import type { MaterialUnit, SupplierMaterial } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/components/shared/empty-state"
import { Field } from "@/components/shared/field"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { Pill } from "@/components/shared/status-badge"

const KEY = ["supplier", "materials"]
const money = z.string().trim().regex(/^\d{1,15}(\.\d{1,2})?$/, "Enter an amount, e.g. 18000")
const schema = z.object({
  materialId: z.string().min(1, "Choose a material"),
  unit: z.enum(["CUBIC_METRE", "TONNE", "TRUCKLOAD"]),
  pricePerUnit: money,
  minimumOrder: money,
  sourceSite: z.string().trim().max(120),
  isAvailable: z.boolean(),
})
type FormValues = z.infer<typeof schema>

function ItemDialog({ open, onOpenChange, item }: { open: boolean; onOpenChange: (o: boolean) => void; item: SupplierMaterial | null }) {
  const qc = useQueryClient()
  const { data: ref } = useReference()
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    values: item
      ? { materialId: item.material.id, unit: item.unit, pricePerUnit: String(Number(item.pricePerUnit)), minimumOrder: String(Number(item.minimumOrder)), sourceSite: item.sourceSite ?? "", isAvailable: item.isAvailable }
      : { materialId: "", unit: "CUBIC_METRE", pricePerUnit: "", minimumOrder: "1", sourceSite: "", isAvailable: true },
  })
  const { errors, isSubmitting } = form.formState
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{item ? `Edit ${item.material.name}` : "Add a material"}</DialogTitle>
          <DialogDescription>Prices are in RWF, per unit, before transport.</DialogDescription>
        </DialogHeader>
        <form
          id="material-form"
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit(async (v) => {
            try {
              const body = { pricePerUnit: v.pricePerUnit, minimumOrder: v.minimumOrder, sourceSite: v.sourceSite || null, isAvailable: v.isAvailable }
              if (item) await api(`/supplier/materials/${item.id}`, { method: "PATCH", body })
              else await api("/supplier/materials", { method: "POST", body: { ...body, materialId: v.materialId, unit: v.unit } })
              await qc.invalidateQueries({ queryKey: KEY })
              await qc.invalidateQueries({ queryKey: ["dashboard", "supplier"] })
              toast.success(item ? "Price updated" : "Material added")
              onOpenChange(false)
            } catch (err) {
              handleFormError(err, form.setError)
            }
          })}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Material" error={errors.materialId?.message}>
              {(control) => (
              <Controller
                control={form.control}
                name="materialId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={!!item}>
                    <SelectTrigger className="w-full" {...control}>
                      <SelectValue placeholder="Choose" />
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
            <Field label="Unit" error={errors.unit?.message}>
              {(control) => (
              <Controller
                control={form.control}
                name="unit"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={(v) => field.onChange(v as MaterialUnit)} disabled={!!item}>
                    <SelectTrigger className="w-full" {...control}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CUBIC_METRE">Cubic metre (m³)</SelectItem>
                      <SelectItem value="TONNE">Tonne</SelectItem>
                      <SelectItem value="TRUCKLOAD">Truckload</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              )}
            </Field>
            <Field label="Price per unit (RWF)" error={errors.pricePerUnit?.message}>
              <Input inputMode="decimal" {...form.register("pricePerUnit")} />
            </Field>
            <Field label="Minimum order" error={errors.minimumOrder?.message}>
              <Input inputMode="decimal" {...form.register("minimumOrder")} />
            </Field>
            <Field label="Quarry or yard (optional)" error={errors.sourceSite?.message} className="sm:col-span-2">
              <Input {...form.register("sourceSite")} />
            </Field>
          </div>
          <div className="flex items-center gap-2">
            <Controller control={form.control} name="isAvailable" render={({ field }) => <Switch id="isAvailable" checked={field.value} onCheckedChange={field.onChange} />} />
            <Label htmlFor="isAvailable" className="font-normal">
              In stock and available to order
            </Label>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="material-form" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />}
            {item ? "Save" : "Add to price list"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PriceListPage() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: KEY, queryFn: () => api<{ items: SupplierMaterial[] }>("/supplier/materials") })
  const [dialog, setDialog] = useState<{ open: boolean; item: SupplierMaterial | null }>({ open: false, item: null })
  const remove = useMutation({
    mutationFn: (id: string) => api(`/supplier/materials/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY })
      toast.success("Removed from price list")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const items = q.data.items
  const add = (
    <Button onClick={() => setDialog({ open: true, item: null })}>
      <Plus /> Add material
    </Button>
  )

  return (
    <div className="space-y-6">
      <PageHeader title="Price list" description="The materials you sell, their unit price and minimum order. Customers see available items." actions={add} />
      {items.length === 0 ? (
        <EmptyState icon={Mountain} title="Your price list is empty" description="Add the materials you supply so customers can order them." action={add} />
      ) : (
        <Card className="py-0 shadow-none">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Material</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="hidden text-right md:table-cell">Minimum</TableHead>
                <TableHead className="hidden lg:table-cell">Source</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead className="w-20 pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="pl-4">
                    <p className="font-medium">{i.material.name}</p>
                    <p className="text-xs text-muted-foreground">Updated {formatDate(i.updatedAt)}</p>
                  </TableCell>
                  <TableCell className="num text-right">
                    {formatMoney(i.pricePerUnit, i.currencyCode)} <span className="text-muted-foreground">/ {unitLabel[i.unit]}</span>
                  </TableCell>
                  <TableCell className="num hidden text-right md:table-cell">
                    {Number(i.minimumOrder)} {unitLabel[i.unit]}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">{i.sourceSite ?? "—"}</TableCell>
                  <TableCell>{i.isAvailable ? <Pill tone="success">Available</Pill> : <Pill tone="neutral">Out of stock</Pill>}</TableCell>
                  <TableCell className="pr-4">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${i.material.name}`} onClick={() => setDialog({ open: true, item: i })}>
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${i.material.name}`} disabled={remove.isPending} onClick={() => remove.mutate(i.id)}>
                        <Trash2 />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <ItemDialog open={dialog.open} item={dialog.item} onOpenChange={(open) => setDialog((d) => ({ ...d, open }))} />
    </div>
  )
}
