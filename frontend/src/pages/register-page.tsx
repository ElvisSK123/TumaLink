import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Link, useNavigate, useSearchParams } from "react-router"
import { Building2, Loader2, Mountain, Truck, UserRound } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/auth/auth-provider"
import { homePathFor } from "@/auth/experiences"
import { handleFormError } from "@/lib/api/errors"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Field } from "@/components/shared/field"
import { DatePicker } from "@/components/shared/date-picker"
import { PasswordInput } from "@/components/shared/password-input"
import { cn } from "@/lib/utils"
import { AuthLayout } from "./auth-layout"

const ACCOUNT_TYPES = [
  { value: "CUSTOMER", label: "Customer", description: "Book freight, materials or a move", icon: UserRound },
  { value: "TRANSPORT_COMPANY", label: "Transport company", description: "Several trucks and drivers", icon: Building2 },
  { value: "TRUCK_OWNER", label: "Truck owner", description: "Your own truck or small fleet", icon: Truck },
  { value: "SUPPLIER", label: "Material supplier", description: "Sell sand, gravel and more", icon: Mountain },
] as const
type AccountType = (typeof ACCOUNT_TYPES)[number]["value"]

const phone = z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use international format, e.g. +250788123456")

const schema = z
  .object({
    accountType: z.enum(["CUSTOMER", "TRANSPORT_COMPANY", "TRUCK_OWNER", "SUPPLIER"]),
    fullName: z.string().trim().min(2, "Enter your full name"),
    email: z.string().trim().email("Enter a valid email address"),
    phone,
    password: z
      .string()
      .min(10, "Use at least 10 characters")
      .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Include at least one letter and one number"),
    companyName: z.string().trim().optional(),
    registrationNumber: z.string().trim().optional(),
    companyPhone: z.string().trim().optional(),
    city: z.string().trim().optional(),
    tradingName: z.string().trim().optional(),
    alsoDriver: z.boolean(),
    licenceNumber: z.string().trim().optional(),
    licenceCategories: z.string().trim().optional(),
    licenceExpiresAt: z.string().optional(),
    acceptTerms: z.literal(true, { message: "You need to accept the terms to continue" }),
  })
  .superRefine((v, ctx) => {
    const need = (field: keyof typeof v, message: string, ok: boolean) => !ok && ctx.addIssue({ code: "custom", path: [field], message })
    const isCompany = v.accountType === "TRANSPORT_COMPANY" || v.accountType === "SUPPLIER"
    if (isCompany) {
      need("companyName", "Enter the registered company name", (v.companyName ?? "").length >= 2)
      need("registrationNumber", "Enter the RDB / TIN number", (v.registrationNumber ?? "").length >= 3)
      need("companyPhone", "Use international format, e.g. +250788123456", phone.safeParse(v.companyPhone ?? "").success)
    }
    if (isCompany || v.accountType === "TRUCK_OWNER") need("city", "Enter your city or district", (v.city ?? "").length >= 2)
    if (v.accountType === "TRUCK_OWNER" && v.alsoDriver) {
      need("licenceNumber", "Enter your licence number", (v.licenceNumber ?? "").length >= 4)
      need("licenceCategories", "e.g. C, CE", /^[A-Za-z0-9]{1,3}(\s*,\s*[A-Za-z0-9]{1,3})*$/.test(v.licenceCategories ?? ""))
      need("licenceExpiresAt", "Enter a future expiry date", !!v.licenceExpiresAt && new Date(v.licenceExpiresAt) > new Date())
    }
  })

type FormValues = z.infer<typeof schema>

function toRequest(v: FormValues) {
  const base = { accountType: v.accountType, fullName: v.fullName, email: v.email, phone: v.phone, password: v.password }
  const licence = {
    licenceNumber: v.licenceNumber,
    licenceCategories: (v.licenceCategories ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean),
    licenceExpiresAt: v.licenceExpiresAt,
  }
  switch (v.accountType) {
    case "TRANSPORT_COMPANY":
    case "SUPPLIER":
      return { ...base, company: { legalName: v.companyName, registrationNumber: v.registrationNumber, phone: v.companyPhone, city: v.city } }
    case "TRUCK_OWNER":
      return {
        ...base,
        business: { city: v.city, tradingName: v.tradingName || undefined, registrationNumber: v.registrationNumber || undefined },
        ...(v.alsoDriver ? { driver: licence } : {}),
      }
    default:
      return base
  }
}

// Map server field paths (e.g. company.legalName) onto this form's flat fields.
const serverFieldMap: Record<string, keyof FormValues> = {
  "company.legalName": "companyName",
  "company.registrationNumber": "registrationNumber",
  "company.phone": "companyPhone",
  "company.city": "city",
  "business.city": "city",
  "business.registrationNumber": "registrationNumber",
  "driver.licenceNumber": "licenceNumber",
  "driver.licenceCategories": "licenceCategories",
  "driver.licenceExpiresAt": "licenceExpiresAt",
}

export function RegisterPage() {
  const { register: registerAccount } = useAuth()
  const navigate = useNavigate()
  // Links from the landing page can preselect the account type, e.g. /register?as=TRUCK_OWNER.
  const [params] = useSearchParams()
  const preselected = ACCOUNT_TYPES.find((t) => t.value === params.get("as"))?.value ?? "CUSTOMER"
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { accountType: preselected, fullName: "", email: "", phone: "+250", password: "", alsoDriver: false } as Partial<FormValues>,
  })
  const { errors, isSubmitting } = form.formState
  const accountType = form.watch("accountType")
  const alsoDriver = form.watch("alsoDriver")
  const isCompany = accountType === "TRANSPORT_COMPANY" || accountType === "SUPPLIER"
  const needsLicence = accountType === "TRUCK_OWNER" && alsoDriver

  return (
    <AuthLayout wide title="Create your TumaLink account" description="Choose how you'll use TumaLink. Business accounts are reviewed before they can take on work.">
      <form
        noValidate
        className="grid gap-6"
        onSubmit={form.handleSubmit(async (values) => {
          try {
            const user = await registerAccount(toRequest(values))
            toast.success("Account created", { description: isCompany || accountType !== "CUSTOMER" ? "We'll review your details and notify you." : undefined })
            navigate(homePathFor(user), { replace: true })
          } catch (err) {
            handleFormError(err, (path, error) => form.setError((serverFieldMap[path] ?? path) as keyof FormValues, error))
          }
        })}
      >
        <fieldset>
          <legend className="mb-2 text-sm font-medium">I am a…</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup">
            {ACCOUNT_TYPES.map((t) => {
              const selected = accountType === t.value
              return (
                <label
                  key={t.value}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-3 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    selected ? "border-primary bg-info-soft" : "hover:bg-muted/50",
                  )}
                >
                  <input type="radio" value={t.value} className="sr-only" aria-label={`${t.label}: ${t.description}`} {...form.register("accountType")} />
                  <t.icon className={cn("mt-0.5 size-4 shrink-0", selected ? "text-primary" : "text-muted-foreground")} />
                  <span>
                    <span className="block text-sm font-medium">{t.label}</span>
                    <span className="block text-xs text-muted-foreground">{t.description}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" error={errors.fullName?.message}>
            <Input autoComplete="name" {...form.register("fullName")} />
          </Field>
          <Field label="Mobile number" error={errors.phone?.message} hint="International format, e.g. +250788123456">
            <Input type="tel" autoComplete="tel" {...form.register("phone")} />
          </Field>
          <Field label="Email" error={errors.email?.message}>
            <Input type="email" autoComplete="email" {...form.register("email")} />
          </Field>
          <Field label="Password" error={errors.password?.message} hint="At least 10 characters, with letters and numbers">
            <PasswordInput autoComplete="new-password" {...form.register("password")} />
          </Field>
        </div>

        {isCompany && (
          <section className="grid gap-4">
            <Separator />
            <h2 className="text-sm font-medium">{accountType === "SUPPLIER" ? "Supplier business" : "Company"} details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Registered company name" error={errors.companyName?.message}>
                <Input autoComplete="organization" {...form.register("companyName")} />
              </Field>
              <Field label="RDB / TIN number" error={errors.registrationNumber?.message}>
                <Input {...form.register("registrationNumber")} />
              </Field>
              <Field label="Company phone" error={errors.companyPhone?.message}>
                <Input type="tel" placeholder="+250…" {...form.register("companyPhone")} />
              </Field>
              <Field label="City or district" error={errors.city?.message}>
                <Input {...form.register("city")} />
              </Field>
            </div>
          </section>
        )}

        {accountType === "TRUCK_OWNER" && (
          <section className="grid gap-4">
            <Separator />
            <h2 className="text-sm font-medium">Your transport business</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Business name (optional)" error={errors.tradingName?.message}>
                <Input {...form.register("tradingName")} />
              </Field>
              <Field label="City or district" error={errors.city?.message}>
                <Input {...form.register("city")} />
              </Field>
              <Field label="TIN (optional)" error={errors.registrationNumber?.message}>
                <Input {...form.register("registrationNumber")} />
              </Field>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="alsoDriver" checked={alsoDriver} onCheckedChange={(c) => form.setValue("alsoDriver", c === true)} />
              <Label htmlFor="alsoDriver" className="font-normal">
                I also drive my truck
              </Label>
            </div>
          </section>
        )}

        {needsLicence && (
          <section className="grid gap-4">
            <Separator />
            <h2 className="text-sm font-medium">Driving licence</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Licence number" error={errors.licenceNumber?.message}>
                <Input {...form.register("licenceNumber")} />
              </Field>
              <Field label="Categories" error={errors.licenceCategories?.message} hint="Comma separated, e.g. C, CE">
                <Input {...form.register("licenceCategories")} />
              </Field>
              <Field label="Expiry date" error={errors.licenceExpiresAt?.message}>
                {(p) => <Controller control={form.control} name="licenceExpiresAt" render={({ field }) => <DatePicker {...p} value={field.value} onChange={field.onChange} min="tomorrow" yearsAhead={10} />} />}
              </Field>
            </div>
          </section>
        )}

        <div className="grid gap-1.5">
          <div className="flex items-start gap-2">
            <Checkbox
              id="acceptTerms"
              className="mt-0.5"
              onCheckedChange={(c) => form.setValue("acceptTerms", (c === true) as true, { shouldValidate: form.formState.isSubmitted })}
            />
            <Label htmlFor="acceptTerms" className="leading-snug font-normal">
              I agree to the TumaLink terms of service and privacy policy, and confirm the details I gave are accurate.
            </Label>
          </div>
          {errors.acceptTerms && <p className="text-xs text-destructive">{errors.acceptTerms.message}</p>}
        </div>

        <Button type="submit" size="lg" disabled={isSubmitting} className="justify-self-start px-5">
          {isSubmitting && <Loader2 className="animate-spin" />}
          Create account
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link to="/sign-in" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  )
}

export type { AccountType }
