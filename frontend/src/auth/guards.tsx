import type { ReactNode } from "react"
import { Navigate, useLocation } from "react-router"
import { Loader2 } from "lucide-react"
import type { RoleKey } from "@/types/domain"
import { useAuth } from "./auth-provider"
import { homePathFor } from "./experiences"

function FullPageSpinner() {
  return (
    <div className="flex min-h-svh items-center justify-center" role="status" aria-label="Loading">
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    </div>
  )
}

/** Signed-in users only. The server enforces permissions; this guard is for navigation. */
export function RequireAuth({ children, role }: { children: ReactNode; role?: RoleKey }) {
  const { status, user } = useAuth()
  const location = useLocation()
  if (status === "loading") return <FullPageSpinner />
  if (!user) return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />
  if (role && !user.roles.includes(role)) return <Navigate to={homePathFor(user)} replace />
  return children
}

export function RedirectIfSignedIn({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  if (status === "loading") return <FullPageSpinner />
  if (user) return <Navigate to={homePathFor(user)} replace />
  return children
}

export function HomeRedirect() {
  const { status, user } = useAuth()
  if (status === "loading") return <FullPageSpinner />
  return <Navigate to={user ? homePathFor(user) : "/sign-in"} replace />
}
