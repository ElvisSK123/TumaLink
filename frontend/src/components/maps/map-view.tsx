import { useEffect, useRef, useState } from "react"
import type { Map as MapboxMap, Marker } from "mapbox-gl"
import { MapPinOff } from "lucide-react"
import { MAPBOX_TOKEN, mapDisplayEnabled } from "@/lib/maps"
import { useTheme } from "@/components/theme/theme-provider"
import { cn } from "@/lib/utils"

export interface MapMarker {
  id: string
  lat: number
  lng: number
  kind: "pickup" | "dropoff" | "truck"
  label: string
  /** Truck markers rotate with the heading when it's known. */
  heading?: number | null
}

const colors = { pickup: "#1b998b", dropoff: "#c2702a", truck: "#3267d6" }
const RWANDA_CENTER: [number, number] = [29.9, -1.95]

function markerElement(m: MapMarker) {
  const el = document.createElement("div")
  el.setAttribute("role", "img")
  el.setAttribute("aria-label", m.label)
  el.title = m.label
  if (m.kind === "truck") {
    el.className = "tl-truck-marker"
    el.innerHTML = `<span class="tl-truck-pulse"></span><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="transform: rotate(${m.heading ?? 0}deg)"><circle cx="12" cy="12" r="11" fill="${colors.truck}" stroke="white" stroke-width="2"/><path d="M12 6l4 9-4-2-4 2z" fill="white"/></svg>`
  } else {
    el.innerHTML = `<svg viewBox="0 0 24 32" width="24" height="32" aria-hidden="true"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.4 12 32 12 32s12-11.6 12-20.3C24 5.2 18.6 0 12 0z" fill="${colors[m.kind]}"/><circle cx="12" cy="11.5" r="4.5" fill="white"/></svg>`
  }
  return el
}

/**
 * Mapbox map with pickup/drop-off pins, an optional route line and live truck markers.
 * mapbox-gl is loaded on demand so pages without maps stay light.
 */
export function MapView({ markers, route, className, fitKey, ariaLabel }: { markers: MapMarker[]; route?: [number, number][] | null; className?: string; fitKey?: string; ariaLabel: string }) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<MapboxMap | null>(null)
  const markerRefs = useRef(new Map<string, Marker>())
  const lib = useRef<typeof import("mapbox-gl").default | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const { resolvedTheme } = useTheme()
  const style = resolvedTheme === "dark" ? "mapbox://styles/mapbox/dark-v11" : "mapbox://styles/mapbox/streets-v12"

  // Create the map once.
  useEffect(() => {
    if (!mapDisplayEnabled || !container.current) return
    let cancelled = false
    void Promise.all([import("mapbox-gl"), import("mapbox-gl/dist/mapbox-gl.css")])
      .then(([mod]) => {
        if (cancelled || !container.current) return
        const mapboxgl = mod.default
        lib.current = mapboxgl
        mapboxgl.accessToken = MAPBOX_TOKEN
        const m = new mapboxgl.Map({ container: container.current, style, center: RWANDA_CENTER, zoom: 7, attributionControl: true, cooperativeGestures: true })
        m.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right")
        m.on("load", () => setReady(true))
        m.on("error", (e) => {
          if (String(e.error?.message ?? "").match(/401|403|token/i)) setFailed(true)
        })
        map.current = m
      })
      .catch(() => setFailed(true))
    return () => {
      cancelled = true
      map.current?.remove()
      map.current = null
      markerRefs.current.clear()
      setReady(false)
    }
    // Style changes are handled below; recreating the map would lose its position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (ready) map.current?.setStyle(style)
  }, [style, ready])

  // Route line.
  useEffect(() => {
    const m = map.current
    if (!ready || !m) return
    const draw = () => {
      const data = { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: route ?? [] } }
      const src = m.getSource("route") as import("mapbox-gl").GeoJSONSource | undefined
      if (src) src.setData(data)
      else {
        m.addSource("route", { type: "geojson", data })
        m.addLayer({ id: "route-casing", type: "line", source: "route", paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.9 }, layout: { "line-cap": "round", "line-join": "round" } })
        m.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": colors.truck, "line-width": 4 }, layout: { "line-cap": "round", "line-join": "round" } })
      }
    }
    if (m.isStyleLoaded()) draw()
    else m.once("style.load", draw)
    m.on("style.load", draw)
    return () => {
      m.off("style.load", draw)
    }
  }, [route, ready])

  // Markers: add, move or remove without rebuilding the map.
  useEffect(() => {
    const m = map.current
    const mapboxgl = lib.current
    if (!ready || !m || !mapboxgl) return
    const seen = new Set<string>()
    for (const mk of markers) {
      seen.add(mk.id)
      const existing = markerRefs.current.get(mk.id)
      if (existing) {
        existing.setLngLat([mk.lng, mk.lat])
        const svg = existing.getElement().querySelector("svg")
        if (svg && mk.kind === "truck") svg.style.transform = `rotate(${mk.heading ?? 0}deg)`
      } else {
        const marker = new mapboxgl.Marker({ element: markerElement(mk), anchor: mk.kind === "truck" ? "center" : "bottom" }).setLngLat([mk.lng, mk.lat]).addTo(m)
        markerRefs.current.set(mk.id, marker)
      }
    }
    for (const [id, marker] of markerRefs.current) {
      if (!seen.has(id)) {
        marker.remove()
        markerRefs.current.delete(id)
      }
    }
  }, [markers, ready])

  // Fit to everything when the set of things to show changes (not on every truck move).
  useEffect(() => {
    const m = map.current
    const mapboxgl = lib.current
    if (!ready || !m || !mapboxgl) return
    const points: [number, number][] = [...markers.map((p) => [p.lng, p.lat] as [number, number]), ...(route ?? [])]
    if (points.length === 0) return
    if (points.length === 1) {
      m.easeTo({ center: points[0], zoom: 13 })
      return
    }
    const bounds = points.reduce((b, p) => b.extend(p), new mapboxgl.LngLatBounds(points[0], points[0]))
    m.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 600 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitKey])

  if (!mapDisplayEnabled || failed) {
    return (
      <div className={cn("flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/40 p-6 text-center text-sm text-muted-foreground", className)}>
        <MapPinOff className="size-5" />
        {failed ? "The map couldn't load. Check the Mapbox token." : "Map display isn't set up yet (needs a Mapbox token)."}
      </div>
    )
  }
  return <div ref={container} className={cn("overflow-hidden rounded-lg border", className)} role="region" aria-label={ariaLabel} />
}
