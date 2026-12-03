import { describe, expect, it, vi } from "vitest"
import { MapboxProvider, toPlace, toRoute } from "./mapbox.provider.ts"
import { metresBetween } from "../tracking/tracking.service.ts"

const kimironko = {
  type: "Feature",
  id: "dXJuOm1ieHBvaTo",
  geometry: { type: "Point", coordinates: [30.1244, -1.9496] as [number, number] },
  properties: {
    mapbox_id: "dXJuOm1ieHBvaTo",
    name: "Kimironko Market",
    full_address: "Kimironko Market, KG 11 Ave, Kigali, Rwanda",
    place_formatted: "Kigali, Rwanda",
    coordinates: { longitude: 30.1244, latitude: -1.9496 },
    context: { country: { name: "Rwanda", country_code: "rw" }, region: { name: "Kigali" }, place: { name: "Kigali" }, district: { name: "Gasabo" } },
  },
}

describe("Mapbox geocoding", () => {
  it("maps a feature onto a TumaLink place", () => {
    expect(toPlace(kimironko)).toEqual({
      placeId: "dXJuOm1ieHBvaTo",
      label: "Kimironko Market, KG 11 Ave, Kigali, Rwanda",
      addressLine: "Kimironko Market",
      city: "Kigali",
      district: "Gasabo",
      countryCode: "RW",
      lat: -1.9496,
      lng: 30.1244,
    })
  })

  it("skips features without coordinates", () => {
    expect(toPlace({ properties: { name: "Nowhere" } })).toBeNull()
  })

  it("sends the query restricted to the given countries, with the token, and parses results", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ features: [kimironko] }), { status: 200 }))
    const p = new MapboxProvider("pk.test-token", fetchMock as unknown as typeof fetch)
    const results = await p.search("kimironko", { countries: ["RW", "UG"], proximity: { lat: -1.95, lng: 30.06 } })
    expect(results).toHaveLength(1)
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]))
    expect(url.pathname).toBe("/search/geocode/v6/forward")
    expect(url.searchParams.get("q")).toBe("kimironko")
    expect(url.searchParams.get("country")).toBe("rw,ug")
    expect(url.searchParams.get("proximity")).toBe("30.06,-1.95")
    expect(url.searchParams.get("access_token")).toBe("pk.test-token")
  })

  it("reports a rejected token without leaking it", async () => {
    const p = new MapboxProvider("pk.secret", (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch)
    await expect(p.search("x", { countries: ["RW"] })).rejects.toThrow("rejected TumaLink's token")
    await expect(p.search("x", { countries: ["RW"] })).rejects.not.toThrow("pk.secret")
  })
})

describe("Mapbox directions", () => {
  it("converts metres and seconds into km and minutes", () => {
    const route = toRoute({ routes: [{ distance: 154_320, duration: 10_830, geometry: { coordinates: [[30.06, -1.95], [29.26, -1.68]] } }] })
    expect(route).toEqual({ distanceKm: 154.32, durationMinutes: 181, geometry: [[30.06, -1.95], [29.26, -1.68]] })
  })

  it("returns null when no route exists", () => {
    expect(toRoute({ routes: [] })).toBeNull()
  })

  it("requests a driving route between the two points", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ routes: [{ distance: 1000, duration: 120, geometry: { coordinates: [] } }] })))
    const p = new MapboxProvider("pk.t", fetchMock as unknown as typeof fetch)
    await p.route({ lat: -1.95, lng: 30.06 }, { lat: -1.68, lng: 29.26 })
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]))
    expect(url.pathname).toBe("/directions/v5/mapbox/driving/30.06,-1.95;29.26,-1.68")
  })
})

describe("metresBetween", () => {
  it("measures Kigali to Musanze as roughly 70 km in a straight line", () => {
    const d = metresBetween({ lat: -1.9441, lng: 30.0619 }, { lat: -1.4998, lng: 29.6344 })
    expect(d).toBeGreaterThan(65_000)
    expect(d).toBeLessThan(75_000)
  })
})
