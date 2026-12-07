import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { api, refreshSession, setAccessToken, setSessionListener } from "@/lib/api/client"
import { closeSocket } from "@/lib/realtime"
import type { SessionResponse, SessionUser } from "@/types/domain"

interface AuthContextValue {
  status: "loading" | "signed-in" | "signed-out"
  user: SessionUser | null
  can: (permission: string) => boolean
  hasRole: (role: SessionUser["roles"][number]) => boolean
  signIn: (email: string, password: string) => Promise<SessionUser>
  register: (body: unknown) => Promise<SessionUser>
  /** Finish a one-time set-password link (drivers added by their company) and sign in. */
  completePasswordSetup: (token: string, password: string) => Promise<SessionUser>
  signOut: () => Promise<void>
  reload: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null)
  const [status, setStatus] = useState<AuthContextValue["status"]>("loading")
  const queryClient = useQueryClient()

  const apply = useCallback((session: SessionResponse | null) => {
    setAccessToken(session?.accessToken ?? null)
    setUser(session?.user ?? null)
    setStatus(session ? "signed-in" : "signed-out")
  }, [])

  useEffect(() => {
    setSessionListener((s) => {
      setUser(s?.user ?? null)
      setStatus(s ? "signed-in" : "signed-out")
    })
    // Restore the session from the refresh cookie on page load.
    void refreshSession().then(apply)
  }, [apply])

  const signIn = useCallback(
    async (email: string, password: string) => {
      const s = await api<SessionResponse>("/auth/login", { method: "POST", body: { email, password } })
      closeSocket()
      queryClient.clear()
      apply(s)
      return s.user
    },
    [apply, queryClient],
  )

  const register = useCallback(
    async (body: unknown) => {
      const s = await api<SessionResponse>("/auth/register", { method: "POST", body })
      queryClient.clear()
      apply(s)
      return s.user
    },
    [apply, queryClient],
  )

  const completePasswordSetup = useCallback(
    async (token: string, password: string) => {
      const s = await api<SessionResponse>("/auth/password-setup", { method: "POST", body: { token, password } })
      closeSocket()
      queryClient.clear()
      apply(s)
      return s.user
    },
    [apply, queryClient],
  )

  const signOut = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined)
    closeSocket()
    queryClient.clear()
    apply(null)
  }, [apply, queryClient])

  const reload = useCallback(async () => {
    const { user: fresh } = await api<{ user: SessionUser }>("/auth/me")
    setUser(fresh)
  }, [])

  const value = useMemo<AuthContextValue>(() => {
    const perms = new Set(user?.permissions ?? [])
    return {
      status,
      user,
      can: (p) => perms.has(p),
      hasRole: (r) => user?.roles.includes(r) ?? false,
      signIn,
      register,
      completePasswordSetup,
      signOut,
      reload,
    }
  }, [status, user, signIn, register, completePasswordSetup, signOut, reload])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>")
  return ctx
}
