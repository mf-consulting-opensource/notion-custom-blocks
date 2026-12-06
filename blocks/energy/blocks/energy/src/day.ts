// The shape of the day: four windows, the energy curve over them, and which task goes where.
// Only Energy is stored on a row. Everything here is derived from it, the order and the clock.
import { phase } from "./session.ts"
import type { Task } from "./task.ts"

export const LEVELS = ["Deep", "Steady", "Light"] as const
export type Level = (typeof LEVELS)[number]

export type Window = {
  id: "morning" | "dip" | "afternoon" | "evening"
  name: string
  level: Level
  /** Minutes after midnight, local time. */
  from: number
  to: number
  /** How many tasks of this level the window carries. */
  room: number
  /** Where it sits across the picture, 0 to 1. */
  x0: number
  x1: number
}

export const WINDOWS: readonly Window[] = [
  { id: "morning", name: "Morning", level: "Deep", from: 420, to: 720, room: 2, x0: 0.035, x1: 0.315 },
  { id: "dip", name: "After lunch", level: "Light", from: 720, to: 840, room: 1, x0: 0.315, x1: 0.51 },
  { id: "afternoon", name: "Afternoon", level: "Steady", from: 840, to: 1050, room: 2, x0: 0.51, x1: 0.76 },
  { id: "evening", name: "Evening", level: "Light", from: 1050, to: 1320, room: 2, x0: 0.76, x1: 0.965 },
]

/** A card is as tall as the energy it takes, so a full window reaches just under the curve. */
export const CARD: Record<Level, number> = { Deep: 124, Steady: 88, Light: 64 }
export const GAP = 8
export const FLOOR = 12

export const stackHeight = (level: Level, count: number) => (count ? FLOOR + count * CARD[level] + (count - 1) * GAP : 0)

// Height of the curve in pixels at points across the picture.
const POINTS: readonly (readonly [number, number])[] = [
  [0, 196], [0.045, 278], [0.16, 326], [0.3, 282], [0.405, 100], [0.535, 208], [0.635, 232], [0.76, 206], [0.87, 172], [0.96, 152], [1, 143],
]

/** Monotone cubic through POINTS: smooth, and never higher or lower than the points around it. */
export function curve(x: number): number {
  const n = POINTS.length
  const at = Math.min(1, Math.max(0, x))
  const slope = (i: number) => (POINTS[i + 1][1] - POINTS[i][1]) / (POINTS[i + 1][0] - POINTS[i][0])
  const tangent = (i: number) => {
    if (i === 0) return slope(0)
    if (i === n - 1) return slope(n - 2)
    const a = slope(i - 1), b = slope(i)
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  }
  let i = 0
  while (i < n - 2 && at > POINTS[i + 1][0]) i++
  const [xa, ya] = POINTS[i], [xb, yb] = POINTS[i + 1]
  const h = xb - xa, t = (at - xa) / h
  return (2 * t ** 3 - 3 * t ** 2 + 1) * ya + (t ** 3 - 2 * t ** 2 + t) * h * tangent(i) + (3 * t ** 2 - 2 * t ** 3) * yb + (t ** 3 - t ** 2) * h * tangent(i + 1)
}

export const windowAt = (minute: number): Window | null => WINDOWS.find((w) => minute >= w.from && minute < w.to) ?? null
export const windowAtX = (x: number): Window => WINDOWS.find((w) => x < w.x1) ?? WINDOWS[WINDOWS.length - 1]

/** Where a time of day sits across the picture; held at the edges outside 7:00 to 22:00. */
export function xAt(minute: number): number {
  const first = WINDOWS[0], last = WINDOWS[WINDOWS.length - 1]
  if (minute <= first.from) return first.x0
  const w = windowAt(minute)
  return w ? w.x0 + ((minute - w.from) / (w.to - w.from)) * (w.x1 - w.x0) : last.x1
}

export const minuteOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
export const clockOf = (minute: number) => `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}`

export type Plan = {
  /** Open tasks per window, first one at the bottom. */
  placed: Record<Window["id"], Task[]>
  unplaced: Task[]
  done: Task[]
  /** How many tasks stick out above the curve, per level that has too many. */
  over: { level: Level; by: number }[]
}

/** Light work goes to the dip first, and to the evening once the dip is full or over. */
export function plan(tasks: readonly Task[], minute: number): Plan {
  const open = tasks.filter((t) => t.status !== "Done")
  const placed: Plan["placed"] = { morning: [], dip: [], afternoon: [], evening: [] }
  for (const t of open) {
    const options = WINDOWS.filter((w) => w.level === t.energy)
    if (!options.length) continue
    const ahead = options.filter((w) => w.to > minute)
    const usable = ahead.length ? ahead : options.slice(-1)
    const target = usable.find((w) => placed[w.id].length < w.room) ?? usable[usable.length - 1]
    placed[target.id].push(t)
  }
  const over = LEVELS.flatMap((level) => {
    const by = WINDOWS.filter((w) => w.level === level).reduce((sum, w) => sum + Math.max(0, placed[w.id].length - w.room), 0)
    return by ? [{ level, by }] : []
  })
  return { placed, unplaced: open.filter((t) => !t.energy), done: tasks.filter((t) => t.status === "Done"), over }
}

/** What to pick up now: the task already being timed, else one that needs this much energy or less. */
export function fitsNow(tasks: readonly Task[], minute: number, now: number): Task | null {
  const running = tasks.find((t) => t.status !== "Done" && phase(t.session, now) === "Running")
  if (running) return running
  // Before the day starts, what fits is what it starts with.
  const level = windowAt(Math.max(minute, WINDOWS[0].from))?.level
  if (!level) return null
  for (const l of LEVELS.slice(LEVELS.indexOf(level))) {
    const match = tasks.find((t) => t.status !== "Done" && t.energy === l)
    if (match) return match
  }
  return null
}

/** The same figure the Today block shows: focused minutes of every task on today's list. */
export const focusedMinutes = (tasks: readonly Task[]) => Math.round(tasks.reduce((sum, t) => sum + t.focusedMinutes, 0) * 10) / 10
