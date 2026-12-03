/** What TumaLink needs from any maps provider. Coordinates are WGS84 decimal degrees. */
export interface LatLng {
  lat: number
  lng: number
}

export interface PlaceResult {
  /** Provider's id for the place (kept on Location.placeId). */
  placeId: string
  label: string
  addressLine: string
  city: string
  district: string | null
  countryCode: string
  lat: number
  lng: number
}

export interface RouteResult {
  distanceKm: number
  durationMinutes: number
  /** GeoJSON LineString coordinates as [lng, lat] pairs. */
  geometry: [number, number][]
}

export interface MapsProvider {
  readonly name: string
  search(query: string, options: { countries: string[]; proximity?: LatLng; limit?: number }): Promise<PlaceResult[]>
  reverse(point: LatLng): Promise<PlaceResult | null>
  route(from: LatLng, to: LatLng): Promise<RouteResult | null>
}
