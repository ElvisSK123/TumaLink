import { useEffect, useId, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Loader2, LocateFixed, MapPin, Search } from "lucide-react"
import { api, ApiError } from "@/lib/api/client"
import { useMapsStatus, type PlaceResult } from "@/lib/maps"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/**
 * Address search (combobox) backed by the API's maps provider. Picking a result fills the
 * structured address and coordinates. Renders nothing when maps aren't configured.
 */
export function AddressSearch({ label, countries = ["RW"], onPick, picked, allowCurrentLocation }: { label: string; countries?: string[]; onPick: (p: PlaceResult) => void; picked?: string | null; allowCurrentLocation?: boolean }) {
  const status = useMapsStatus()
  const id = useId()
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [locating, setLocating] = useState(false)
  const [locError, setLocError] = useState<string | null>(null)
  const debounced = useDebounced(query.trim(), 300)
  const box = useRef<HTMLDivElement>(null)

  const results = useQuery({
    queryKey: ["maps", "search", debounced, countries.join(",")],
    queryFn: () => api<{ items: PlaceResult[] }>("/maps/search", { query: { q: debounced, countries: countries.join(",") } }).then((r) => r.items),
    enabled: !!status.data?.enabled && debounced.length >= 3,
    staleTime: 10 * 60_000,
    retry: false,
  })
  const items = results.data ?? []

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener("mousedown", close)
    return () => document.removeEventListener("mousedown", close)
  }, [])

  if (!status.data?.enabled) return null

  const pick = (p: PlaceResult) => {
    onPick(p)
    setQuery("")
    setOpen(false)
  }

  const useCurrentLocation = () => {
    setLocError(null)
    if (!("geolocation" in navigator)) return setLocError("This browser can't share its location.")
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { place } = await api<{ place: PlaceResult }>("/maps/reverse", { query: { lat: pos.coords.latitude, lng: pos.coords.longitude } })
          // Keep the precise GPS point, not the address centre.
          pick({ ...place, lat: pos.coords.latitude, lng: pos.coords.longitude })
        } catch (err) {
          setLocError(err instanceof ApiError ? err.message : "Couldn't find an address here.")
        } finally {
          setLocating(false)
        }
      },
      (err) => {
        setLocating(false)
        setLocError(err.code === err.PERMISSION_DENIED ? "Location permission was refused." : "Couldn't get your location.")
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    )
  }

  const listId = `${id}-list`
  return (
    <div ref={box} className="relative grid gap-1.5">
      <label htmlFor={id} className="text-sm leading-none font-medium">
        {label}
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={id}
            role="combobox"
            aria-expanded={open && items.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && items[active] ? `${listId}-${active}` : undefined}
            autoComplete="off"
            className="pl-8"
            placeholder="Search a place, street or landmark"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setOpen(true)
              setActive(0)
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (!items.length) return
              if (e.key === "ArrowDown") {
                e.preventDefault()
                setActive((a) => (a + 1) % items.length)
              } else if (e.key === "ArrowUp") {
                e.preventDefault()
                setActive((a) => (a - 1 + items.length) % items.length)
              } else if (e.key === "Enter" && open) {
                e.preventDefault()
                pick(items[active])
              } else if (e.key === "Escape") setOpen(false)
            }}
          />
          {results.isFetching && <Loader2 className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
        </div>
        {allowCurrentLocation && (
          <Button type="button" variant="outline" size="icon" onClick={useCurrentLocation} disabled={locating} aria-label="Use my current location" title="Use my current location">
            {locating ? <Loader2 className="animate-spin" /> : <LocateFixed />}
          </Button>
        )}
      </div>
      {picked && (
        <p className="flex items-center gap-1 text-xs text-success">
          <MapPin className="size-3" /> Pinned on the map: {picked}
        </p>
      )}
      {locError && <p className="text-xs text-destructive">{locError}</p>}
      {open && debounced.length >= 3 && (
        <ul id={listId} role="listbox" aria-label={`${label} suggestions`} className="absolute top-full z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border bg-popover p-1 shadow-md">
          {results.isError && <li className="px-3 py-2 text-sm text-muted-foreground">{results.error instanceof ApiError ? results.error.message : "Search isn't available right now."}</li>}
          {results.isSuccess && items.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No places found. You can type the address below.</li>}
          {items.map((p, i) => (
            <li
              key={p.placeId}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cn("cursor-pointer rounded-md px-3 py-2 text-sm", i === active ? "bg-accent" : "hover:bg-muted")}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(p)
              }}
            >
              <span className="block font-medium">{p.addressLine}</span>
              <span className="block text-xs text-muted-foreground">{p.label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
