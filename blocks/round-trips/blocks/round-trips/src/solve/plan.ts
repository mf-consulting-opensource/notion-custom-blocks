// From drivers and stops (as read from the two databases) to one tour per driver plus the stops that can't be
// routed. Assignments are never changed: each driver's tour uses only the stops assigned to that driver.
import { approxTour } from "./approx.ts"
import { exactTour } from "./exact.ts"
import { distanceMatrix, locationProblem, type LocationProblem, type Point } from "./geo.ts"

/** Up to this many stops the order is proven shortest (Held-Karp); above it, nearest neighbour + 2-opt. */
export const EXACT_MAX_STOPS = 12

export type DriverInput = { id: string; name: string; depotName: string; lat: number | null; lng: number | null }
export type StopInput = { id: string; name: string; lat: number | null; lng: number | null; driverIds: string[] }

export type RoutedStop = { id: string; name: string; lat: number; lng: number }
export type Tour = {
  driver: { id: string; name: string; depotName: string }
  depot: Point | null
  depotProblem: LocationProblem | null
  /** Stops in visiting order; the tour starts and ends at the depot. */
  stops: RoutedStop[]
  /** legsKm[i] is the leg arriving at stops[i]; the last entry is the leg back to the depot. */
  legsKm: number[]
  totalKm: number
  method: "exact" | "approximate"
}
export type NotRoutedReason = "unassigned" | "unknown_driver" | "several_drivers" | "missing_location" | "location_out_of_range" | "depot_unusable"
export type NotRouted = { id: string; name: string; reasons: NotRoutedReason[]; driverNames: string[] }
export type Plan = { tours: Tour[]; notRouted: NotRouted[] }

/** Page ids arrive dashed from the API and sometimes undashed; compare them in one form. */
export const normId = (id: string) => id.replace(/-/g, "").toLowerCase()

export function solveTour(depot: Point, stops: RoutedStop[]): { stops: RoutedStop[]; legsKm: number[]; totalKm: number; method: Tour["method"] } {
  const d = distanceMatrix([depot, ...stops])
  const method = stops.length <= EXACT_MAX_STOPS ? "exact" : "approximate"
  const { order } = method === "exact" ? exactTour(d) : approxTour(d)
  const legsKm: number[] = []
  let at = 0
  for (const i of order) { legsKm.push(d[at][i]); at = i }
  if (order.length) legsKm.push(d[at][0])
  return { stops: order.map(i => stops[i - 1]), legsKm, totalKm: legsKm.reduce((a, b) => a + b, 0), method }
}

const byName = <T extends { name: string; id: string }>(a: T, b: T) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)

/**
 * The cache maps a driver's inputs (depot plus its own stops) to its tour, so a change to one driver returns the
 * very same tour object for every other driver. Entries no longer in use are dropped.
 */
export function planRoutes(drivers: DriverInput[], stops: StopInput[], cache: Map<string, Tour> = new Map()): Plan {
  const known = new Map(drivers.map(d => [normId(d.id), d]))
  const mine = new Map<string, RoutedStop[]>(drivers.map(d => [normId(d.id), []]))
  const notRouted: NotRouted[] = []
  for (const s of [...stops].sort(byName)) {
    const reasons: NotRoutedReason[] = []
    const assigned = [...new Set(s.driverIds.map(normId))]
    const found = assigned.filter(id => known.has(id))
    if (assigned.length === 0) reasons.push("unassigned")
    else if (found.length < assigned.length) reasons.push("unknown_driver")
    else if (found.length > 1) reasons.push("several_drivers")
    const loc = locationProblem(s.lat, s.lng)
    if (loc === "missing") reasons.push("missing_location")
    if (loc === "out_of_range") reasons.push("location_out_of_range")
    const driver = found.length === 1 && assigned.length === 1 ? known.get(found[0])! : null
    if (driver && locationProblem(driver.lat, driver.lng)) reasons.push("depot_unusable")
    if (reasons.length) {
      notRouted.push({ id: s.id, name: s.name, reasons, driverNames: found.map(id => known.get(id)!.name) })
      continue
    }
    mine.get(normId(driver!.id))!.push({ id: s.id, name: s.name, lat: s.lat!, lng: s.lng! })
  }
  const used = new Map<string, Tour>()
  const tours = drivers.map(d => {
    const own = mine.get(normId(d.id))!
    const key = JSON.stringify([d.id, d.name, d.depotName, d.lat, d.lng, own.map(s => [s.id, s.name, s.lat, s.lng])])
    let tour = cache.get(key)
    if (!tour) {
      const depotProblem = locationProblem(d.lat, d.lng)
      const driver = { id: d.id, name: d.name, depotName: d.depotName }
      tour = depotProblem
        ? { driver, depot: null, depotProblem, stops: [], legsKm: [], totalKm: 0, method: "exact" }
        : { driver, depot: { lat: d.lat!, lng: d.lng! }, depotProblem: null, ...solveTour({ lat: d.lat!, lng: d.lng! }, own) }
    }
    used.set(key, tour)
    return tour
  })
  cache.clear()
  for (const [k, v] of used) cache.set(k, v)
  return { tours, notRouted }
}
