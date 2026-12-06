// Working-day arithmetic on plain day numbers (days since 1970-01-01), so no
// time zone or daylight-saving change can move a date.

/**
 * Days nobody works on, besides Saturday and Sunday. Edit these two lists to match your own calendar.
 * FIXED_HOLIDAYS are month-day pairs that repeat every year. EASTER_HOLIDAYS are offsets in days
 * from Easter Sunday: -2 is Good Friday, 1 is Easter Monday.
 */
export const FIXED_HOLIDAYS = ["12-24", "12-25", "12-31", "01-01"]
export const EASTER_HOLIDAYS = [-2, 1]

const DAY = 86_400_000
/** Full timestamps (not plain dates) are read as their calendar day in this time zone. */
export const ZONE = "Europe/Berlin"

/** Accepts `2026-12-03` or a full timestamp, which is read as its calendar day in ZONE. */
export function toDay(iso: string): number {
  const date = iso.includes("T")
    ? new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso))
    : iso.slice(0, 10)
  const ms = Date.parse(`${date}T00:00:00Z`)
  if (Number.isNaN(ms)) throw new Error(`Not a date: ${iso}`)
  return Math.round(ms / DAY)
}

export const toIso = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10)
export const today = (): number => toDay(new Date().toISOString())

/** Easter Sunday of a year (Gregorian calendar, the Meeus/Jones/Butcher method), as a day number. */
export function easter(year: number): number {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const l = (32 + 2 * e + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return Math.round(Date.UTC(year, month - 1, day) / DAY)
}

const holidaysByYear = new Map<number, Set<number>>()
export function isHoliday(day: number): boolean {
  const year = Number(toIso(day).slice(0, 4))
  let days = holidaysByYear.get(year)
  if (!days) {
    days = new Set([...FIXED_HOLIDAYS.map((md) => toDay(`${year}-${md}`)), ...EASTER_HOLIDAYS.map((n) => easter(year) + n)])
    holidaysByYear.set(year, days)
  }
  return days.has(day)
}

/** 0 = Sunday … 6 = Saturday */
export const weekday = (day: number): number => (((day + 4) % 7) + 7) % 7

export function isWorkday(day: number): boolean {
  const w = weekday(day)
  return w !== 0 && w !== 6 && !isHoliday(day)
}

/** The day itself if it is a working day, otherwise the next one. */
export function onOrAfter(day: number): number {
  while (!isWorkday(day)) day++
  return day
}

export function onOrBefore(day: number): number {
  while (!isWorkday(day)) day--
  return day
}

/** Moves by whole working days. `addWorkdays(friday, 1)` is the following Monday. */
export function addWorkdays(day: number, count: number): number {
  const step = count < 0 ? -1 : 1
  for (let left = Math.abs(count); left > 0; ) {
    day += step
    if (isWorkday(day)) left--
  }
  return day
}

/** Working days after `from`, up to and including `to`. Negative when `to` is earlier. */
export function workdaysBetween(from: number, to: number): number {
  if (to < from) return -workdaysBetween(to, from)
  let n = 0
  for (let d = from + 1; d <= to; d++) if (isWorkday(d)) n++
  return n
}

/** Length of a task in working days; a task is never shorter than one day. */
export const duration = (start: number, end: number): number => Math.max(1, workdaysBetween(start - 1, end))
