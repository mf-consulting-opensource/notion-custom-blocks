// Display helpers. Everything shown in TZ, the channel's time zone: change it to yours.
import { addDays, nextSlot, zonedParts, zonedToUtc } from "./lib/next-slot.ts"

export const TZ = "Europe/Berlin"
/** The posting schedule: weekdays at 09:45. "Next slot" picks the first free time in it. Change it to yours. */
export const SCHEDULE = [
  ...["mon", "tue", "wed", "thu", "fri"].map((day) => ({ day, times: ["09:45"], paused: false })),
  ...["sat", "sun"].map((day) => ({ day, times: ["09:45"], paused: true })),
]
const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...opts })
export const hm = (iso: string | Date) => fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso))
export const dayLabel = (iso: string | Date) => fmt({ weekday: "short", day: "numeric", month: "short" }).format(new Date(iso))
export const longWhen = (iso: string) => `${dayLabel(iso)} ${zonedParts(iso, TZ).year} · ${hm(iso)}`

export function dayIdxOf(iso: string | Date, now: Date): number {
  const p = zonedParts(new Date(iso).toISOString(), TZ)
  const n = zonedParts(now.toISOString(), TZ)
  return Math.round((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(n.year, n.month - 1, n.day)) / 864e5)
}
export function rel(iso: string, now: Date) {
  const i = dayIdxOf(iso, now)
  return i === 0 ? "Today" : i === 1 ? "Tomorrow" : i === -1 ? "Yesterday" : dayLabel(iso).split(" ")[0]!
}
export const relShort = (iso: string, now: Date) => {
  const i = dayIdxOf(iso, now)
  return `${i >= 0 && i < 7 ? rel(iso, now) : dayLabel(iso)} ${hm(iso)}`
}
export function whenShort(iso: string, now: Date) {
  const i = dayIdxOf(iso, now)
  return i === 0 ? "Today" : i === -1 ? "Yesterday" : fmt({ day: "numeric", month: "short" }).format(new Date(iso))
}

/** Calendar day `i` days from today (Berlin), with weekday. */
export function dayInfo(i: number, now: Date) {
  const d = addDays(zonedParts(now.toISOString(), TZ), i)
  return { ...d, dow: new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay(), i }
}
export type DayInfo = ReturnType<typeof dayInfo>
export const atDay = (di: DayInfo, hhmm: string) => {
  const [hour, minute] = hhmm.split(":").map(Number) as [number, number]
  return zonedToUtc({ year: di.year, month: di.month, day: di.day, hour, minute }, TZ)
}
export const slotsOf = (dow: number) => {
  const e = SCHEDULE.find((d) => d.day === WD[dow])
  return e && !e.paused ? e.times : []
}
export const nextFreeSlot = (now: Date, taken: string[]) => nextSlot({ schedule: SCHEDULE, timezone: TZ, now: now.toISOString(), taken })
export const sameInstant = (a: string | null, b: string | null) => a !== null && b !== null && Date.parse(a) === Date.parse(b)
