import { toIso, weekday } from "./calendar.ts"
import type { Task } from "./schedule.ts"

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export const monthOf = (day: number) => Number(toIso(day).slice(5, 7)) - 1
export const short = (day: number) => `${Number(toIso(day).slice(8))} ${MONTHS[monthOf(day)]}`
export const long = (day: number) => `${DAYS[weekday(day)]} ${short(day)}`
export const span = (a: number, b: number) => (a === b ? short(a) : `${short(a)} – ${short(b)}`)
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
export const phaseName = (phase: string) => phase.replace(/^\d+\s+/, "")

export const byRef = (a: Task, b: Task) => a.ref.localeCompare(b.ref, "en", { numeric: true }) || a.start - b.start
export function phasesOf(tasks: Task[]): { phase: string; tasks: Task[] }[] {
  const groups = Map.groupBy([...tasks].sort(byRef), (t) => t.phase)
  return [...groups].map(([phase, list]) => ({ phase, tasks: list })).sort((a, b) => a.phase.localeCompare(b.phase, "en", { numeric: true }))
}
