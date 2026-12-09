// Projects a tour onto a small SVG canvas: longitudes unwrapped around the depot (so a tour across the
// antimeridian stays together), x scaled by cos(latitude), the whole thing fitted with padding.
import type { Point } from "./geo.ts"

export type XY = { x: number; y: number }

export function project(points: Point[], width: number, height: number, pad: number): XY[] {
  if (points.length === 0) return []
  const ref = points[0]
  const meanLat = points.reduce((s, p) => s + p.lat, 0) / points.length
  const k = Math.cos((meanLat * Math.PI) / 180)
  const raw = points.map(p => ({ x: (((p.lng - ref.lng + 540) % 360) - 180) * k, y: -p.lat }))
  const xs = raw.map(p => p.x), ys = raw.map(p => p.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const span = Math.max(x1 - x0, y1 - y0)
  if (span < 1e-12) return raw.map(() => ({ x: width / 2, y: height / 2 }))
  const scale = Math.min((width - 2 * pad) / (x1 - x0 || Infinity), (height - 2 * pad) / (y1 - y0 || Infinity))
  const ox = (width - (x1 - x0) * scale) / 2, oy = (height - (y1 - y0) * scale) / 2
  return raw.map(p => ({ x: ox + (p.x - x0) * scale, y: oy + (p.y - y0) * scale }))
}
