import type { SessionResponse } from "@/types/domain"

const BASE = `${import.meta.env.VITE_API_URL ?? ""}/api/v1`

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
  /** Field-level messages from a VALIDATION_FAILED response, keyed by path. */
  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {}
    return Object.fromEntries((this.details as { path: string; message: string }[]).map((d) => [d.path, d.message]))
  }
}

// The access token lives only in memory. The refresh token is an httpOnly cookie the browser sends to /auth.
let accessToken: string | null = null
let onSessionChange: ((s: SessionResponse | null) => void) | null = null

export function setSessionListener(fn: (s: SessionResponse | null) => void) {
  onSessionChange = fn
}
export const getAccessToken = () => accessToken

export function setAccessToken(token: string | null) {
  accessToken = token
}

async function parse(res: Response) {
  if (res.status === 204) return null
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    // Not JSON: e.g. the dev proxy's error page while the API restarts.
  }
  if (!res.ok) {
    const e = data?.error
    const fallback =
      res.status === 502 || res.status === 503 || res.status === 504
        ? "Can't reach the TumaLink server right now. It may be restarting. Try again in a moment."
        : `Request failed (${res.status})`
    throw new ApiError(res.status, e?.code ?? "INTERNAL", e?.message ?? fallback, e?.details)
  }
  return data
}

let refreshing: Promise<SessionResponse | null> | null = null

/** Exchanges the refresh cookie for a new access token. Concurrent callers share one request. */
export function refreshSession(): Promise<SessionResponse | null> {
  refreshing ??= fetch(`${BASE}/auth/refresh`, { method: "POST", credentials: "include" })
    .then(async (res) => {
      if (!res.ok) return null
      return (await res.json()) as SessionResponse
    })
    .catch(() => null)
    .then((session) => {
      accessToken = session?.accessToken ?? null
      onSessionChange?.(session)
      return session
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE"

export async function api<T>(path: string, options: { method?: Method; body?: unknown; query?: Record<string, string | number | undefined> } = {}): Promise<T> {
  const url = new URL(`${BASE}${path}`, window.location.origin)
  for (const [k, v] of Object.entries(options.query ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v))

  const isForm = options.body instanceof FormData
  const send = () =>
    fetch(url, {
      method: options.method ?? "GET",
      credentials: "include",
      headers: {
        // FormData sets its own multipart boundary.
        ...(options.body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
    })

  let res: Response
  try {
    res = await send()
  } catch {
    throw new ApiError(0, "NETWORK", "Can't reach the TumaLink server. Check your connection and that the API is running.")
  }
  if (res.status === 401 && !path.startsWith("/auth/")) {
    const session = await refreshSession()
    if (session) res = await send()
  }
  return parse(res) as Promise<T>
}

/** Downloads a protected file (sent with the access token) and returns a temporary browser URL for it. */
export async function fetchFileUrl(path: string): Promise<string> {
  const get = () => fetch(`${BASE}${path}`, { credentials: "include", headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} })
  let res = await get()
  if (res.status === 401 && (await refreshSession())) res = await get()
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, data?.error?.code ?? "INTERNAL", data?.error?.message ?? "Couldn't open the file")
  }
  return URL.createObjectURL(await res.blob())
}
