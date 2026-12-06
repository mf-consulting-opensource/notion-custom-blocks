// Light by the real sun over one place. The height of the sun is scaled so that a December
// noon still feels like midday; sunrise and sunset keep their true times.
import { clamp, lerp, lerp3, norm, smooth, type V3 } from "./math.ts"

const hex = (h: string): V3 => [0, 2, 4].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)) as V3

type Stop = { at: number; top: V3; mid: V3; low: V3; sun: V3; power: number; ambTop: V3; ambLow: V3; ambient: number; cloud: V3; haze: number }
const stop = (at: number, top: string, mid: string, low: string, sun: string, power: number, ambTop: string, ambLow: string, ambient: number, cloud: string, haze: number): Stop =>
  ({ at, top: hex(top), mid: hex(mid), low: hex(low), sun: hex(sun), power, ambTop: hex(ambTop), ambLow: hex(ambLow), ambient, cloud: hex(cloud), haze })

// `at` is the scaled height of the sun in degrees.
const STOPS = [
  stop(-20, "0b1630", "1b2f52", "3f5a78", "a9c4ee", 0.62, "5f7fb8", "2b3d52", 0.4, "43587c", 0.95),
  stop(-9, "14244e", "3a4f8a", "9c86ac", "a9bdea", 0.6, "7288cc", "3d4a66", 0.56, "7d74a8", 0.8),
  stop(-2, "2f4f92", "8387ba", "ffae7c", "ff9f6a", 1.5, "93a4e0", "5f6a5c", 0.72, "ff9f88", 0.72),
  stop(6, "5a8dc0", "b9c9cf", "fcd9a2", "ffc883", 2.5, "a9c2de", "8d7a58", 0.66, "ffdcb4", 0.82),
  stop(18, "3f8bcb", "93c8e0", "eaf0d8", "ffe3b0", 2.7, "a2caec", "8f9560", 0.72, "fff8ea", 0.6),
  stop(42, "2f82cc", "7fc0e6", "dbf0ee", "fff0cf", 2.75, "a2d0f2", "8a9f5c", 0.74, "ffffff", 0.48),
]

export type Light = Omit<Stop, "at" | "power" | "ambient"> & {
  dir: V3
  sunDir: V3
  moonDir: V3
  /** 0 by day, 1 deep in the night. Lamps, stars and fireflies follow it. */
  night: number
  /** Which ink reads on this sky. */
  ink: "dark" | "light"
}

const RAD = Math.PI / 180

/** Where the sun is computed for. Set these to your own place (degrees, east and north positive). */
export const LATITUDE = 52.52
export const LONGITUDE = 13.4

export function sunAt(date: Date) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1)
  const dayOfYear = (date.getTime() - start) / 86400000
  const decl = -23.44 * RAD * Math.cos(((dayOfYear + 10) / 365.24) * 2 * Math.PI)
  const lat = LATITUDE * RAD
  const solarHour = (((date.getTime() / 3600000) % 24) + LONGITUDE / 15) % 24
  const turn = (solarHour - 12) * 15 * RAD
  const sinAlt = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(turn)
  const noon = 90 - LATITUDE + decl / RAD
  const alt = Math.asin(sinAlt) / RAD
  return { altitude: alt > 0 ? (alt / noon) * 42 : alt, turn }
}

export function lightAt(date: Date): Light {
  const { altitude, turn } = sunAt(date)
  const a = clamp(altitude, -20, 42)
  let i = 0
  while (i < STOPS.length - 2 && a > STOPS[i + 1].at) i++
  const A = STOPS[i], B = STOPS[i + 1]
  const t = smooth(0, 1, (a - A.at) / (B.at - A.at)) * 0.5 + ((a - A.at) / (B.at - A.at)) * 0.5
  const mix = (k: "top" | "mid" | "low" | "sun" | "ambTop" | "ambLow" | "cloud") => lerp3(A[k], B[k], t)

  // Crosses the sky in front of you, left to right, so trees are lit from behind or the side.
  const across = clamp(turn / 1.9, -1, 1)
  const sunDir = norm([Math.sin(across * 1.0 + 0.2), Math.sin(Math.max(a, -20) * RAD) + 0.02, -Math.cos(across * 1.0 + 0.2) * 0.9])
  const moonDir = norm([0.17, 0.165, -0.95])
  const moonLight = norm([0.5, 0.5, -0.72]) // a little higher than it looks, so the grove keeps its shape
  // The directional light hands over from sun to moon while both are faint.
  const moonlit = altitude < -5.5
  const hand = moonlit ? smooth(-5.5, -11, altitude) : smooth(-5.5, 1, altitude)
  const power = lerp(A.power, B.power, t) * hand
  const low = mix("low")
  // Mornings are a little rosier and cooler than evenings.
  const morning = (turn < 0 ? 1 : 0) * smooth(-12, 0, altitude) * (1 - smooth(8, 24, altitude))
  const rosy = hex("f6c3c0")
  const shade = 1 - 0.35 * smooth(-1, -16, altitude)
  const ambient = lerp(A.ambient, B.ambient, t)
  const scale = (c: V3, s: number): V3 => [c[0] * s, c[1] * s, c[2] * s]
  const dir = moonlit ? moonLight : norm([sunDir[0], Math.max(0.2, sunDir[1]), sunDir[2]] as V3)
  return {
    top: mix("top"), mid: lerp3(mix("mid"), hex("c9b6d2"), morning * 0.3), low: lerp3(low, rosy, morning * 0.45),
    sun: scale(mix("sun"), power), ambTop: scale(mix("ambTop"), ambient * shade), ambLow: scale(mix("ambLow"), ambient * shade),
    cloud: mix("cloud"), haze: lerp(A.haze, B.haze, t),
    dir, sunDir, moonDir, night: smooth(1, -9, altitude), ink: altitude > 2 ? "dark" : "light",
  }
}

/** Moments to look at on purpose, as hours of the local day relative to today's sun. */
export const MOMENTS = ["now", "morning", "midday", "evening", "dusk", "night"] as const
export type Moment = (typeof MOMENTS)[number]

export function momentDate(moment: Moment, now: Date): Date {
  if (moment === "now") return now
  const base = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const at = (h: number) => new Date(base + h * 3600000)
  if (moment === "midday") return at(11.1)
  if (moment === "night") return at(22.6)
  const wanted = { morning: 8, evening: 9, dusk: -4.2 }[moment]
  // Walk the day in five-minute steps to the moment the sun stands at that height.
  const [from, to, step] = moment === "morning" ? [1, 11, 1 / 12] : [22, 11.2, -1 / 12]
  for (let h = from; step > 0 ? h < to : h > to; h += step) if (sunAt(at(h)).altitude >= wanted) return at(h)
  return at(11.1)
}
