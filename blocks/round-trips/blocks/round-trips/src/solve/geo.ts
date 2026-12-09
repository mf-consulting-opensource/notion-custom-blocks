// Great-circle (haversine) distances on a sphere with the mean Earth radius. Straight-line, not road distance.
export type Point = { lat: number; lng: number }

/** Mean Earth radius in km (IUGG). */
export const EARTH_RADIUS_KM = 6371.0088

const rad = (deg: number) => (deg * Math.PI) / 180

export function haversineKm(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

export type LocationProblem = "missing" | "out_of_range"

/** Why a latitude/longitude pair can't be routed, or null when it can. */
export function locationProblem(lat: number | null | undefined, lng: number | null | undefined): LocationProblem | null {
  if (lat == null || lng == null) return "missing"
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return "out_of_range"
  return null
}

/** Full distance matrix; index 0 is the depot. */
export function distanceMatrix(points: Point[]): number[][] {
  return points.map(a => points.map(b => (a === b ? 0 : haversineKm(a, b))))
}
