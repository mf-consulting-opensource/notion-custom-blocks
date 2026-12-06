// Next slot: the first open time in a channel's posting schedule.
// Pure; no I/O. Used by the simulated publisher and by the block's "Next slot"
// label. The time the publisher accepted is always what a receipt shows.

export type ScheduleDay = { day: string; times: string[]; paused: boolean }
export type LocalTime = { year: number; month: number; day: number; hour: number; minute: number }

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const

/** Wall-clock parts of an instant in a time zone. */
export function zonedParts(iso: string | number, timeZone: string): LocalTime & { weekday: string } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
  })
  const parts = Object.fromEntries(fmt.formatToParts(new Date(iso)).map((p) => [p.type, p.value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: String(parts.weekday).slice(0, 3).toLowerCase(),
  }
}

/** UTC ISO string for a wall-clock time in a time zone (DST-aware). */
export function zonedToUtc(t: LocalTime, timeZone: string): string {
  const wanted = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute)
  let guess = wanted
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, timeZone)
    const seen = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
    const diff = wanted - seen
    if (diff === 0) break
    guess += diff
  }
  return new Date(guess).toISOString()
}

/** Adds whole days to a local calendar date. */
export function addDays(t: { year: number; month: number; day: number }, n: number) {
  const d = new Date(Date.UTC(t.year, t.month - 1, t.day + n))
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }
}

export function nextSlot(opts: { schedule: ScheduleDay[]; timezone: string; now: string; taken?: string[]; horizonDays?: number }): string | null {
  const { schedule, timezone, now } = opts
  const taken = new Set((opts.taken ?? []).map((t) => new Date(t).toISOString()))
  const today = zonedParts(now, timezone)
  const nowMs = Date.parse(now)
  for (let offset = 0; offset < (opts.horizonDays ?? 60); offset++) {
    const date = addDays(today, offset)
    const weekday = DAYS[new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay()]!
    const entry = schedule.find((d) => d.day === weekday)
    if (!entry || entry.paused) continue
    const times = [...entry.times].sort()
    for (const hhmm of times) {
      const [hour, minute] = hhmm.split(":").map(Number) as [number, number]
      const at = zonedToUtc({ ...date, hour, minute }, timezone)
      if (Date.parse(at) <= nowMs || taken.has(at)) continue
      return at
    }
  }
  return null
}
