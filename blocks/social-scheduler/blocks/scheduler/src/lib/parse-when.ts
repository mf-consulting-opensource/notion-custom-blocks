// "Pick time" input: natural-ish English and German phrases → an instant.
// "tue 9", "sat 11", "morgen 8:30", "2.12. 10:00", "in 3 days", "heute 18 uhr".
// A day without a time takes the first free queue slot (weekends: 10:00).
// Pure and DST-aware (wall clock in the channel's time zone). Used by the block.

import { addDays, zonedParts, zonedToUtc, type ScheduleDay } from "./next-slot.ts"

export type ParseContext = { now: string; timezone: string; schedule: ScheduleDay[]; taken?: string[] }
export type ParseResult = { at: string } | { err: string } | null

const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]
const WD2: Record<string, number> = { mo: 1, tu: 2, di: 2, we: 3, mi: 3, th: 4, do: 4, fr: 5, sa: 6, su: 0, so: 0 }
const HINT = "Try “wed 9:45”, “sat 11” or “2.12. 10:00”"
const DAY_MS = 864e5

export function parseWhen(raw: string, ctx: ParseContext): ParseResult {
  if (!raw.trim()) return null
  const tz = ctx.timezone
  const nowMs = Date.parse(ctx.now)
  const today = zonedParts(ctx.now, tz)
  const taken = new Set((ctx.taken ?? []).map((t) => new Date(t).toISOString()))
  const dayInfo = (i: number) => {
    const d = addDays(today, i)
    return { ...d, dow: new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay() }
  }
  const atDay = (di: ReturnType<typeof dayInfo>, hhmm: string) => {
    const [hour, minute] = hhmm.split(":").map(Number) as [number, number]
    return zonedToUtc({ year: di.year, month: di.month, day: di.day, hour, minute }, tz)
  }
  const slotsOf = (dow: number) => {
    const e = ctx.schedule.find((d) => d.day === WD[dow])
    return e && !e.paused ? [...e.times].sort() : []
  }

  let s = ` ${raw.trim().toLowerCase()} `
  let dayIdx: number | null = null
  let byWeekday = false
  let time: string | null = null
  let m: RegExpMatchArray | null

  if (/\b(today|heute|tonight)\b/.test(s)) {
    dayIdx = 0
    s = s.replace(/\b(today|heute|tonight)\b/, " ")
  } else if (/(übermorgen|uebermorgen|day after tomorrow)/.test(s)) {
    dayIdx = 2
    s = s.replace(/(übermorgen|uebermorgen|day after tomorrow)/, " ")
  } else if (/\b(tomorrow|tmrw|tmr|morgen)\b/.test(s)) {
    dayIdx = 1
    s = s.replace(/\b(tomorrow|tmrw|tmr|morgen)\b/, " ")
  }
  if ((m = s.match(/\bin\s+(\d+)\s*(d|days?|tagen?)\b/))) {
    dayIdx = Number(m[1])
    s = s.replace(m[0], " ")
  }
  if ((m = s.match(/\s(\d{1,2})([./])(\d{1,2})(\.|[./]\d{2,4})?(?=\s)/))) {
    const rest = s.replace(m[0], " ")
    const day = Number(m[1])
    const month = Number(m[3])
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && (m[2] === "/" || m[4] || /\d/.test(rest))) {
      const t0 = Date.UTC(today.year, today.month - 1, today.day)
      let t = Date.UTC(today.year, month - 1, day)
      if (t < t0) t = Date.UTC(today.year + 1, month - 1, day)
      dayIdx = Math.round((t - t0) / DAY_MS)
      s = rest
    }
  }
  if (dayIdx === null && (m = s.match(/\b(next\s+)?(mo|tu|di|we|mi|th|do|fr|sa|su|so)[a-zäöü]*\b/))) {
    dayIdx = (WD2[m[2]!]! - dayInfo(0).dow + 7) % 7
    if (m[1] && dayIdx === 0) dayIdx = 7
    byWeekday = true
    s = s.replace(m[0], " ")
  }
  let badTime = false
  if ((m = s.match(/\b(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm|uhr|h)?\b/))) {
    let h = Number(m[1])
    const mi = m[2] ? Number(m[2]) : 0
    if (m[3] === "pm" && h < 12) h += 12
    if (m[3] === "am" && h === 12) h = 0
    if (h < 24 && mi < 60) time = `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`
    else badTime = true
  }
  if (badTime || (dayIdx === null && !time)) return { err: HINT }
  if (dayIdx === null) {
    dayIdx = Date.parse(atDay(dayInfo(0), time!)) <= nowMs ? 1 : 0
  }
  let di = dayInfo(dayIdx)
  if (!time) {
    const free = slotsOf(di.dow).find((t) => Date.parse(atDay(di, t)) > nowMs && !taken.has(atDay(di, t)))
    time = free ?? (di.dow === 0 || di.dow === 6 ? "10:00" : "09:45")
  }
  let at = atDay(di, time)
  if (Date.parse(at) <= nowMs && byWeekday && dayIdx === 0) {
    dayIdx = 7
    di = dayInfo(7)
    at = atDay(di, time)
  }
  if (Date.parse(at) <= nowMs) return { err: "That time has already passed" }
  if (dayIdx > 90) return { err: "Keep it within the next three months" }
  return { at }
}
