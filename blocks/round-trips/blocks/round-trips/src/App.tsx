import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { useQuerySubscription, useTheme } from "@notionhq/custom-blocks/react"
import { useEffect, useMemo, useRef, useState } from "react"
import { toDriver, toStop } from "./read.ts"
import { EXACT_MAX_STOPS, planRoutes, type NotRouted, type Plan, type Tour } from "./solve/plan.ts"
import { TourCard } from "./TourCard.tsx"

const LIMIT = 200
const clock = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", second: "2-digit" })

declare global {
  interface Window { __routes?: { snapshots: number; computedAt: string; plan: Plan | null } }
}

export function App() {
  const theme = useTheme()
  // Recompute asks Notion for fresh rows: a changed limit replaces both subscriptions.
  const [bump, setBump] = useState(0)
  const drivers = useQuerySubscription(NotionDataSource.fromKey("drivers").createQuery({ sorts: [{ key: "name", direction: "ascending" }] }), { limit: LIMIT + bump })
  const stops = useQuerySubscription(NotionDataSource.fromKey("stops").createQuery({ sorts: [{ key: "name", direction: "ascending" }] }), { limit: LIMIT + bump })

  const cache = useRef(new Map<string, Tour>())
  const snapshots = useRef(0)
  const [computedAt, setComputedAt] = useState<Date | null>(null)
  const ready = drivers.items.length > 0 || drivers.status === "success"
  const plan = useMemo(() => {
    if (!ready || (stops.status === "loading" && stops.items.length === 0)) return null
    return planRoutes(drivers.items.map(toDriver), stops.items.map(toStop), cache.current)
  }, [drivers.items, stops.items, ready, stops.status])

  useEffect(() => {
    if (!plan) return
    snapshots.current++
    const now = new Date()
    setComputedAt(now)
    window.__routes = { snapshots: snapshots.current, computedAt: now.toISOString(), plan }
  }, [plan])

  const error = drivers.status === "error" ? drivers.error.message : stops.status === "error" ? stops.error.message : null
  const loading = drivers.status === "loading" || stops.status === "loading"
  const routed = plan?.tours.reduce((n, t) => n + t.stops.length, 0) ?? 0

  return (
    <main className="routes" data-theme={theme}>
      <header className="head">
        <div>
          <h1>Shortest round trips</h1>
          <p className="sub">One tour per driver, from the depot and back. Stops stay with the driver they are assigned to.</p>
        </div>
        <div className="meta">
          <span aria-live="polite">{loading ? "Reading Notion…" : computedAt ? `Computed ${clock(computedAt)}` : ""}</span>
          <button type="button" onClick={() => setBump(b => (b ? 0 : 1))} disabled={loading}>Recompute</button>
        </div>
      </header>

      {error && <p className="alert" role="alert">Couldn’t read the databases: {error}</p>}
      {(drivers.hasMore || stops.hasMore) && <p className="alert">More than {LIMIT} rows: only the first {LIMIT} are routed.</p>}

      {!plan ? (
        <p className="plain">Reading drivers and stops…</p>
      ) : plan.tours.length === 0 ? (
        <p className="plain">No drivers yet. Add a row to the Drivers database with a depot latitude and longitude.</p>
      ) : (
        <>
          <section className="cards">
            {plan.tours.map((t, i) => <TourCard key={t.driver.id} tour={t} hue={i} />)}
          </section>
          <NotRoutedList items={plan.notRouted} />
          <p className="honest">
            <strong>Distances are straight lines</strong> (great-circle, haversine) between latitude and longitude, not road distances.{" "}
            <strong>Exact</strong> means the shortest of all possible orders, proven by Held-Karp dynamic programming (up to {EXACT_MAX_STOPS} stops).{" "}
            <strong>Approximate</strong> means nearest neighbour improved by 2-opt: usually close, with no claim to be the shortest.
            {" "}{routed} stops routed, {plan.notRouted.length} not routed.
          </p>
        </>
      )}
    </main>
  )
}

const REASON: Record<NotRouted["reasons"][number], string> = {
  unassigned: "no driver assigned",
  unknown_driver: "its driver no longer exists",
  several_drivers: "assigned to more than one driver",
  missing_location: "no latitude or longitude",
  location_out_of_range: "latitude or longitude out of range",
  depot_unusable: "its driver’s depot has no usable location",
}

function NotRoutedList({ items }: { items: NotRouted[] }) {
  if (items.length === 0) return null
  return (
    <section className="notrouted">
      <h2>Not routed ({items.length})</h2>
      <ul>
        {items.map(n => (
          <li key={n.id}>
            <span className="nr-name">{n.name}</span>
            <span className="nr-why">{n.reasons.map(r => REASON[r]).join(", ")}{n.driverNames.length ? ` (${n.driverNames.join(", ")})` : ""}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
