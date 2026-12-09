// What the page shows for a moment in Berlin: the greeting, and which tasks belong to Today and This week.
import { addDays, berlinDay, berlinTime, daysBetween, ZONE } from "./dates.ts"
import type { Task } from "./task.ts"

export type Part = "morning" | "afternoon" | "evening"
/** 05:00 to 11:59 morning, 12:00 to 17:59 afternoon, the rest evening. Berlin wall time. */
export function partOfDay(now: Date): Part {
  const h = Number(berlinTime(now).slice(0, 2))
  return h >= 5 && h < 12 ? "morning" : h >= 12 && h < 18 ? "afternoon" : "evening"
}

/** "Good morning, Ada" with the first name only; a neutral greeting when no name is known. */
export function greeting(now: Date, name: string | null | undefined): string {
  const first = name?.trim().split(/\s+/)[0]
  const base = `Good ${partOfDay(now)}`
  return first ? `${base}, ${first}` : base
}

export const longDate = (now: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, weekday: "long", day: "numeric", month: "long" }).format(now)

/** Weekday name for a YYYY-MM-DD (noon UTC, so it is the same day in Berlin). */
export const weekdayOf = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(new Date(`${day}T12:00:00Z`))
const shortWeekday = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(new Date(`${day}T12:00:00Z`))

export const WEEK_DAYS = 6

export type TodayItem = Task & { overdueSince: string | null }
export type WeekGroup = { day: string; label: string; tasks: Task[] }
export type Plan = { today: TodayItem[]; open: number; week: WeekGroup[]; weekCount: number }

const byOrder = (a: Task, b: Task) => a.order - b.order || a.title.localeCompare(b.title)

/**
 * Today: open tasks planned for today or earlier (earlier ones softly flagged), plus what was finished today.
 * This week: open tasks planned for the next six days, one group per day. Done tasks from other days are left out.
 */
export function plan(tasks: Task[], today: string): Plan {
  const last = addDays(today, WEEK_DAYS)
  const todayItems: TodayItem[] = []
  const later = new Map<string, Task[]>()
  for (const t of tasks) {
    if (t.status === "Done") {
      if (t.completed?.day === today) todayItems.push({ ...t, overdueSince: null })
      continue
    }
    if (!t.day || t.day <= today) {
      todayItems.push({ ...t, overdueSince: t.day && t.day < today ? t.day : null })
    } else if (t.day <= last) {
      later.set(t.day, [...(later.get(t.day) ?? []), t])
    }
  }
  // Open first (overdue at the top), then done in the order they were finished.
  todayItems.sort((a, b) => {
    const da = a.status === "Done", db = b.status === "Done"
    if (da !== db) return da ? 1 : -1
    if (da) return (a.completed?.time ?? "").localeCompare(b.completed?.time ?? "")
    if (!!a.overdueSince !== !!b.overdueSince) return a.overdueSince ? -1 : 1
    return byOrder(a, b)
  })
  const week = [...later.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, list]) => ({ day, label: daysBetween(today, day) === 1 ? "Tomorrow" : weekdayOf(day), tasks: list.sort(byOrder) }))
  return {
    today: todayItems,
    open: todayItems.filter((t) => t.status !== "Done").length,
    week,
    weekCount: week.reduce((n, g) => n + g.tasks.length, 0),
  }
}

/** "since Mon" or "since 2 Dec" for an overdue task. */
export function overdueLabel(since: string, today: string): string {
  const gap = daysBetween(since, today)
  if (gap === 1) return "since yesterday"
  if (gap < 7) return `since ${shortWeekday(since)}`
  return `since ${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${since}T12:00:00Z`))}`
}

export const todayIn = (now: Date) => berlinDay(now)
