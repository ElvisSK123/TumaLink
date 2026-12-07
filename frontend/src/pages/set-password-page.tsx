import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Link, useNavigate } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/auth/auth-provider"
import { homePathFor } from "@/auth/experiences"
import { api } from "@/lib/api/client"
import { errorMessage, handleFormError } from "@/lib/api/errors"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Field } from "@/components/shared/field"
import { PasswordInput } from "@/components/shared/password-input"
import { AuthLayout } from "./auth-layout"

const schema = z
  .object({
    password: z
      .string()
      .min(10, "Use at least 10 characters")
      .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Include at least one letter and one number"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords don't match" })

/** Reads the one-time token from the link (#token=…) once, then removes it from the address bar. */
function useLinkToken() {
  const [token] = useState(() => {
    const t = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? ""
    if (t) window.history.replaceState(null, "", window.location.pathname)
    return t
  })
  return token
}

/** Page a new driver opens from the link their company sent, to choose a password. */
export function SetPasswordPage() {
  const token = useLinkToken()
  const { completePasswordSetup } = useAuth()
  const navigate = useNavigate()
  const check = useQuery({
    queryKey: ["password-setup", token],
    queryFn: () => api<{ fullName: string; email: string }>("/auth/password-setup/check", { method: "POST", body: { token } }),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  })
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { password: "", confirm: "" } })
  const { errors, isSubmitting } = form.formState

  if (!token || check.isError) {
    return (
      <AuthLayout title="This link doesn't work">
        <Alert>
          <AlertTitle>Link expired or already used</AlertTitle>
          <AlertDescription>{token ? errorMessage(check.error) : "The link is incomplete."} Ask the company that added you to send a new link from their Drivers page.</AlertDescription>
        </Alert>
        <p className="mt-6 text-sm text-muted-foreground">
          Already set your password?{" "}
          <Link to="/sign-in" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title={check.data ? `Welcome, ${check.data.fullName.split(" ")[0]}` : "Choose your password"}
      description={check.data ? <>Choose a password for {check.data.email}. You'll use it with this email to sign in to TumaLink.</> : undefined}
    >
      {check.isPending ? (
        <div className="space-y-3">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
      ) : (
        <form
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit(async ({ password }) => {
            try {
              const user = await completePasswordSetup(token, password)
              toast.success("Password saved. You're signed in.")
              navigate(homePathFor(user), { replace: true })
            } catch (err) {
              handleFormError(err, form.setError)
            }
          })}
        >
          <Field label="New password" error={errors.password?.message} hint="At least 10 characters, with a letter and a number">
            <PasswordInput autoComplete="new-password" {...form.register("password")} />
          </Field>
          <Field label="Repeat the password" error={errors.confirm?.message}>
            <PasswordInput autoComplete="new-password" {...form.register("confirm")} />
          </Field>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />}
            Save password and sign in
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
