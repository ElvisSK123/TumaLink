import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Link } from "react-router"
import { ArrowLeft, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/auth/auth-provider"
import { homePathFor } from "@/auth/experiences"
import { api } from "@/lib/api/client"
import { handleFormError } from "@/lib/api/errors"
import { roleLabel } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/shared/field"
import { PageHeader } from "@/components/shared/page-header"
import { BackHomeButton } from "@/components/layout/back-home-button"
import { BrandWordmark } from "@/components/layout/brand-logo"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { NotificationSettingsCard } from "@/features/notifications/notification-settings"

const schema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name"),
  phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use international format, e.g. +250788123456"),
})

export function AccountPage() {
  const { user, reload } = useAuth()
  const qc = useQueryClient()
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), values: { fullName: user?.fullName ?? "", phone: user?.phone ?? "" } })
  if (!user) return null
  const { errors, isSubmitting, isDirty } = form.formState

  return (
    <div className="min-h-svh bg-background">
      <header className="flex h-14 items-center justify-between border-b px-4 md:px-8">
        <Link to="/" aria-label="TumaLink home page" className="rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <BrandWordmark className="h-4" />
        </Link>
        <div className="flex items-center gap-1">
          <BackHomeButton />
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link to={homePathFor(user)}>
            <ArrowLeft /> Back to dashboard
          </Link>
        </Button>
        <PageHeader title="Account settings" description={`${user.email} · ${user.roles.map((r) => roleLabel[r]).join(", ")}`} />
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>Profile</CardTitle>
            <CardDescription>Your name and mobile number are shared with the people you work with on a booking.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              className="grid gap-4"
              onSubmit={form.handleSubmit(async (values) => {
                try {
                  await api("/users/me", { method: "PATCH", body: values })
                  await reload()
                  void qc.invalidateQueries({ queryKey: ["notification-settings"] })
                  toast.success("Profile saved")
                } catch (err) {
                  handleFormError(err, form.setError)
                }
              })}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" error={errors.fullName?.message}>
                  <Input {...form.register("fullName")} />
                </Field>
                <Field label="Mobile number" error={errors.phone?.message}>
                  <Input type="tel" {...form.register("phone")} />
                </Field>
              </div>
              <Button type="submit" disabled={isSubmitting || !isDirty} className="justify-self-start">
                {isSubmitting && <Loader2 className="animate-spin" />}
                Save changes
              </Button>
            </form>
          </CardContent>
        </Card>
        <NotificationSettingsCard />
      </main>
    </div>
  )
}
