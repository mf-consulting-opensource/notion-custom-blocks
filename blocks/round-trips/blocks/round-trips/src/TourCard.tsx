import { project } from "./solve/draw.ts"
import type { Tour } from "./solve/plan.ts"

const km = (x: number) => `${x.toFixed(1)} km`
const W = 320, H = 190, PAD = 16

export function TourCard({ tour, hue }: { tour: Tour; hue: number }) {
  const n = tour.stops.length
  return (
    <article className={`card hue-${hue % 4}`}>
      <div className="card-top">
        <div>
          <h3>{tour.driver.name}</h3>
          <p className="depot">from {tour.driver.depotName}</p>
        </div>
        <div className="total">{tour.depot ? km(tour.totalKm) : "–"}</div>
      </div>
      <p className={`label ${tour.method}`}>
        <span className="chip">{tour.method === "exact" ? "Exact" : "Approximate"}</span>
        <span>{n} {n === 1 ? "stop" : "stops"} · {tour.method === "exact" ? "proven shortest" : "not proven shortest"}</span>
      </p>
      {tour.depot ? <TourSvg tour={tour} /> : <p className="plain">The depot has no usable latitude and longitude, so this driver can’t be routed.</p>}
      {tour.depot && (
        <ol className="legs">
          <li className="leg depot-leg"><span className="num">D</span><span className="nm">{tour.driver.depotName}</span><span className="d">start</span></li>
          {tour.stops.map((s, i) => (
            <li className="leg" key={s.id}><span className="num">{i + 1}</span><span className="nm">{s.name}</span><span className="d">{km(tour.legsKm[i])}</span></li>
          ))}
          {n > 0 && <li className="leg depot-leg"><span className="num">D</span><span className="nm">Back to the depot</span><span className="d">{km(tour.legsKm[n])}</span></li>}
          {n === 0 && <li className="leg"><span className="num" /><span className="nm">No stops assigned</span><span className="d">0.0 km</span></li>}
        </ol>
      )}
    </article>
  )
}

function TourSvg({ tour }: { tour: Tour }) {
  const pts = project([tour.depot!, ...tour.stops], W, H, PAD)
  const path = pts.length > 1 ? `M${pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("L")}Z` : ""
  const [depot, ...stops] = pts
  return (
    <svg className="map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Tour of ${tour.driver.name}: ${tour.stops.length} stops, ${km(tour.totalKm)}`}>
      {path && <path d={path} className="route" />}
      {stops.map((p, i) => (
        <g key={tour.stops[i].id}>
          <circle cx={p.x} cy={p.y} r={9} className="stop" />
          <text x={p.x} y={p.y + 3.8} className="stop-n">{i + 1}</text>
        </g>
      ))}
      <rect x={depot.x - 8} y={depot.y - 8} width={16} height={16} rx={3} className="depot-mark" />
      <text x={depot.x} y={depot.y + 3.8} className="depot-n">D</text>
    </svg>
  )
}
