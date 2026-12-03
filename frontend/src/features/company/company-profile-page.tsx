import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import type { Company, CompanyType } from "@/types/domain"
import { api } from "@/lib/api/client"
import { handleFormError } from "@/lib/api/errors"
import { companyTypeLabel, formatDate } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/shared/field"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { VerificationBadge } from "@/components/shared/status-badge"
import { VerificationNotice } from "@/components/shared/verification-notice"
import { DocumentsPanel } from "@/features/documents/documents-panel"

const schema = z.object({
  tradingName: z.string().trim().max(160),
  phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use international format, e.g. +250788123456"),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email")]),
  city: z.string().trim().min(2, "Enter the city or district"),
  addressLine: z.string().trim().min(2, "Enter the street address"),
})

export function CompanyProfilePage({ types, title = "Business profile" }: { types: CompanyType[]; title?: string }) {
  const qc = useQueryClient()
  const query = useQuery({ queryKey: ["companies", "mine"], queryFn: () => api<{ items: Company[] }>("/companies/mine") })
  const company = query.data?.items.find((c) => types.includes(c.type))
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    values: company
      ? { tradingName: company.tradingName ?? "", phone: company.phone, email: company.email ?? "", city: company.address?.city ?? "", addressLine: company.address?.addressLine ?? "" }
      : undefined,
  })

  if (query.isPending) return <PageSkeleton />
  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />
  if (!company) return <QueryError error={new Error("No business is linked to this account.")} />
  const { errors, isSubmitting, isDirty } = form.formState

  return (
    <div className="space-y-6">
      <PageHeader title={title} description={`${companyTypeLabel[company.type]} · registered ${formatDate(company.createdAt)}`} />
      <VerificationNotice status={company.verificationStatus} subject={company.tradingName ?? company.legalName} note={company.verificationNote} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>Registration</CardTitle>
            <CardDescription>Contact TumaLink support to change these.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 text-sm">
              <div>
                <dt className="text-muted-foreground">Legal name</dt>
                <dd className="font-medium">{company.legalName}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">RDB / TIN</dt>
                <dd className="num font-medium">{company.registrationNumber ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Verification</dt>
                <dd className="mt-0.5">
                  <VerificationBadge status={company.verificationStatus} />
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <Card className="shadow-none lg:col-span-2">
          <CardHeader>
            <CardTitle>Contact details</CardTitle>
            <CardDescription>Shown to customers on bookings you handle.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              className="grid gap-4"
              onSubmit={form.handleSubmit(async (v) => {
                try {
                  await api(`/companies/${company.id}`, { method: "PATCH", body: { ...v, tradingName: v.tradingName || null, email: v.email || null } })
                  await qc.invalidateQueries({ queryKey: ["companies", "mine"] })
                  toast.success("Business profile saved")
                } catch (err) {
                  handleFormError(err, form.setError)
                }
              })}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Trading name" error={errors.tradingName?.message}>
                  <Input {...form.register("tradingName")} />
                </Field>
                <Field label="Phone" error={errors.phone?.message}>
                  <Input type="tel" {...form.register("phone")} />
                </Field>
                <Field label="Email" error={errors.email?.message}>
                  <Input type="email" {...form.register("email")} />
                </Field>
                <Field label="City or district" error={errors.city?.message}>
                  <Input {...form.register("city")} />
                </Field>
                <Field label="Street address" error={errors.addressLine?.message} className="sm:col-span-2">
                  <Input {...form.register("addressLine")} />
                </Field>
              </div>
              <Button type="submit" disabled={isSubmitting || !isDirty} className="justify-self-start">
                {isSubmitting && <Loader2 className="animate-spin" />}
                Save changes
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>Company papers</CardTitle>
          <CardDescription>TumaLink checks these against the RDB and RRA records before verifying your business.</CardDescription>
        </CardHeader>
        <CardContent>
          <DocumentsPanel
            kind="company"
            id={company.id}
            types={["COMPANY_REGISTRATION", "TAX_CERTIFICATE", "OTHER"]}
            required={company.type === "OWNER_OPERATOR" ? [] : ["COMPANY_REGISTRATION"]}
            canUpload={company.memberRole !== "DISPATCHER"}
          />
        </CardContent>
      </Card>
    </div>
  )
}
