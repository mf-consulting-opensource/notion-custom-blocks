// All OKR arithmetic. What the screen shows is what gets added up, so every line can be checked by hand:
//   key result progress = (actual - start) / (target - start), held between 0 and 100, whole percent
//   points              = weight share * progress, two decimals (exact when the weights add up to 100)
//   objective progress  = sum(weight * progress) / sum(weight), rounded to 0.1
// The Notion formulas "Progress %" (scripts/schema.mjs) follow the same two lines.
// This file is identical in blocks/okr-visualiser and blocks/what-moves-this-objective. Keep it that way.

export type Direction = "higher" | "lower"
export type KrNumbers = {
  start: number | null
  target: number | null
  actual: number | null
  weight: number | null
  direction: Direction
}
export type KrState = "ok" | "past-target" | "below-start" | "no-actual" | "incomplete"

const roundHalfUp = (n: number) => Math.floor(n + 0.5 + 1e-9)
export const round1 = (n: number) => roundHalfUp(n * 10) / 10
const round2 = (n: number) => roundHalfUp(n * 100) / 100

export function progressOf(kr: KrNumbers): { progress: number; raw: number; state: KrState } {
  const { start, target, actual } = kr
  if (start === null || target === null) return { progress: 0, raw: 0, state: "incomplete" }
  if (actual === null) return { progress: 0, raw: 0, state: "no-actual" }
  if (start === target) {
    // "Hold the line": there is no distance to cover, so it is met or it is not.
    const met = kr.direction === "lower" ? actual <= target : actual >= target
    return { progress: met ? 100 : 0, raw: met ? 100 : 0, state: "ok" }
  }
  const raw = ((actual - start) / (target - start)) * 100
  const progress = roundHalfUp(Math.min(100, Math.max(0, raw)))
  return { progress, raw: roundHalfUp(raw), state: raw > 100 ? "past-target" : raw < 0 ? "below-start" : "ok" }
}

const weightOf = (kr: KrNumbers) => Math.max(0, kr.weight ?? 0)

export type Share = { weight: number; share: number; progress: number; points: number; open: number }
export type Rollup = { progress: number | null; sum: number; totalWeight: number; shares: Share[] }

/** Split `total` (in hundredths) over `exact` values so the rounded parts add up to it (largest remainder). */
export function apportion(exact: number[], total: number): number[] {
  const cents = exact.map(v => v * 100)
  const floors = cents.map(v => Math.floor(v + 1e-9))
  let left = Math.round(total * 100) - floors.reduce((a, b) => a + b, 0)
  const order = cents.map((v, i) => ({ i, rest: v - floors[i] })).sort((a, b) => b.rest - a.rest || a.i - b.i)
  for (const { i } of order) {
    if (left <= 0) break
    floors[i] += 1
    left -= 1
  }
  return floors.map(v => v / 100)
}

export function rollup(krs: KrNumbers[]): Rollup {
  const totalWeight = krs.reduce((sum, kr) => sum + weightOf(kr), 0)
  const progress = krs.map(kr => progressOf(kr).progress)
  if (totalWeight === 0) {
    return { progress: null, sum: 0, totalWeight, shares: krs.map((_, i) => ({ weight: 0, share: 0, progress: progress[i], points: 0, open: 0 })) }
  }
  const exact = krs.map((kr, i) => (weightOf(kr) * progress[i]) / totalWeight)
  const weighted = krs.reduce((sum, kr, i) => sum + weightOf(kr) * progress[i], 0)
  const sum = round2(weighted / totalWeight)
  const points = apportion(exact, sum)
  return {
    progress: roundHalfUp((weighted * 10) / totalWeight) / 10,
    sum,
    totalWeight,
    shares: krs.map((kr, i) => {
      const share = (weightOf(kr) / totalWeight) * 100
      return { weight: weightOf(kr), share, progress: progress[i], points: points[i], open: Math.max(0, round2(share - points[i])) }
    }),
  }
}

/** The company figure: objectives weighted against each other, same rule as one level down. */
export function rollupObjectives(items: { weight: number | null; progress: number | null }[]): number | null {
  const counted = items.filter(i => i.progress !== null && (i.weight ?? 0) > 0)
  const weight = counted.reduce((sum, i) => sum + (i.weight ?? 0), 0)
  if (weight === 0) return null
  return round1(counted.reduce((sum, i) => sum + (i.weight ?? 0) * (i.progress ?? 0), 0) / weight)
}

/** A 1-2-5 step that splits the distance into about 40 parts, never finer than the metric's decimals. */
export function stepFor(kr: KrNumbers): number {
  const decimals = decimalsOf(kr.start, kr.target, kr.actual)
  const rough = Math.abs((kr.target ?? 0) - (kr.start ?? 0)) / 40
  const floor = 10 ** -decimals
  if (rough <= floor) return floor
  const base = 10 ** Math.floor(Math.log10(rough))
  return Math.max(floor, Number(([1, 2, 5, 10].find(m => m * base >= rough - 1e-9)! * base).toPrecision(3)))
}

/** Actual that corresponds to a dragged water level, snapped to the metric's step. */
export function actualAt(level: number, kr: KrNumbers): number | null {
  const { start, target } = kr
  if (start === null || target === null || start === target) return null
  const held = Math.min(100, Math.max(0, level))
  if (held === 0) return start
  if (held === 100) return target
  const step = stepFor(kr)
  const value = Math.round((start + ((target - start) * held) / 100) / step) * step
  return Number(Math.min(Math.max(start, target), Math.max(Math.min(start, target), value)).toFixed(3))
}

export const decimalsOf = (...values: (number | null)[]) =>
  Math.min(3, Math.max(0, ...values.map(v => (v === null ? 0 : (String(v).split(".")[1] ?? "").length))))

/** "1,180", "1180", "4.2" and "4,2" all parse. Returns null for anything that is not one number. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(/\s/g, "").replace("−", "-")
  if (/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(t)) return Number(t.replace(/,/g, ""))
  if (!/^-?(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) return null
  const n = Number(t.replace(",", "."))
  return Number.isFinite(n) ? n : null
}

const DAY = 86_400_000
/**
 * The time zone for "today" (quarter pace, check-in dates) and for check-in timestamps. By default it is the
 * viewer's own zone. Set a fixed zone, such as "Europe/Berlin", if the whole team should share one calendar day.
 */
export const TIME_ZONE: string = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"

/** Today's date and minute in `timeZone`, whatever zone the viewer's computer is in. */
export function zonedNow(now = new Date(), timeZone = TIME_ZONE): { date: string; stamp: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now).map(x => [x.type, x.value]),
  )
  const date = `${p.year}-${p.month}-${p.day}`
  return { date, stamp: `${date}T${p.hour}:${p.minute}:00` }
}

/** Share of a quarter such as "Q4 2026" that has passed at the end of `date`. */
export function quarterElapsed(quarter: string, date: string): number | null {
  const m = /^Q([1-4]) (\d{4})$/.exec(quarter)
  if (!m) return null
  const first = (Number(m[1]) - 1) * 3
  const from = Date.UTC(Number(m[2]), first, 1)
  const to = Date.UTC(Number(m[2]), first + 3, 1)
  const at = Date.parse(`${date}T00:00:00Z`) + DAY
  return Math.round(Math.min(1, Math.max(0, (at - from) / (to - from))) * 100)
}
