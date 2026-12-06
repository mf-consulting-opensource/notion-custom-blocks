// What a planted tree is, how it grows out of a focus session, and what the streak means.
// Everything is derived from the task row, so a retry, a double click or a reload
// computes the same tree again instead of a second one.
import type { NotionPageData, NotionPagePropertyInputMap } from "@notionhq/custom-blocks/pages"
import { addDays, localDay, localTime, readDateTime, ZONE } from "./dates.ts"
import { elapsedExact, type Session } from "./session.ts"
import type { Task } from "./task.ts"

export const SPECIES = ["Morrowbloom", "Emberel", "Silverlin", "Fennspire", "Hollin", "Veilwood"] as const
export type Species = (typeof SPECIES)[number]

/** The kind of work decides the species, so a stand of one colour means something. */
const BY_AREA: Record<string, Species> = {
  Writing: "Morrowbloom",
  Design: "Emberel",
  Planning: "Silverlin",
  Admin: "Fennspire",
  Errands: "Hollin",
}
export const speciesFor = (area: string | null): Species => BY_AREA[area ?? ""] ?? "Veilwood"

export type Tree = {
  /** Page ID of the row; null while the tree only exists in this block. */
  page: string | null
  /** `<task page id>:<local day>`. One task plants at most one tree a day. */
  key: string
  name: string
  species: Species
  seed: number
  day: string
  time: string | null
  minutes: number
  /** 0 a seed, 1 fully grown. */
  growth: number
  /** False for a sapling kept from a session that stopped early. */
  finished: boolean
  waterings: number
  wateredOn: string | null
  task: string | null
}

export const plantKey = (taskId: string, day: string) => `${taskId.replaceAll("-", "")}:${day}`

/** FNV-1a, kept to 31 bits so it is a plain positive number in Notion. */
export function seedFrom(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 1) || 1
}

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** Minutes of this task that belong to `day`: its total, less what earlier days' trees already hold. */
export function dayMinutes(task: Pick<Task, "key" | "focusedMinutes">, trees: Tree[], day: string): number {
  const earlier = trees.filter((t) => t.task === task.key && t.day !== day).reduce((sum, t) => sum + t.minutes, 0)
  return Math.max(0, round(task.focusedMinutes - earlier, 1))
}

/**
 * How grown the tree is. A session always ends at a full tree. Minutes already spent today
 * give it a head start, so a sapling that was left standing continues rather than restarts.
 */
export function growthNow(before: number, session: Session | null, now: number): number {
  if (session) return clamp01((before + elapsedExact(session, now) / 60) / (before + session.minutes))
  // Finished without a running session: at least a young tree, a full one from 25 minutes.
  return clamp01(Math.max(0.38, before / 25))
}

/** The row to write when a task is finished, or when a session is stopped early. */
export function treeFor(task: Task, trees: Tree[], now: number, finished: boolean): Tree {
  const day = localDay(new Date(now))
  const key = plantKey(task.key, day)
  const standing = trees.find((t) => t.key === key)
  const before = dayMinutes(task, trees, day)
  const seconds = task.session ? Math.floor(elapsedExact(task.session, now)) : 0
  return {
    page: standing?.page ?? null,
    key,
    name: task.title,
    species: standing?.species ?? speciesFor(task.area),
    seed: standing?.seed ?? seedFrom(key),
    day,
    // The place in the grove follows the first planting, so the tree never moves.
    time: standing ? standing.time : localTime(new Date(now)),
    minutes: round(before + seconds / 60, 1),
    // Done is done: a task finished before the time is up still gets its whole tree, a little smaller for its minutes.
    growth: finished && task.session ? 1 : round(Math.max(standing?.growth ?? 0, growthNow(before, task.session, now)), 3),
    finished: finished || (standing?.finished ?? false),
    waterings: standing?.waterings ?? 0,
    wateredOn: standing?.wateredOn ?? null,
    task: task.key,
  }
}

/** Two rows with one key (two devices at the same second) are one tree. The oldest wins. */
export function unique(trees: Tree[]): Tree[] {
  const byKey = new Map<string, Tree>()
  for (const t of trees) {
    const other = byKey.get(t.key)
    if (!other || (t.finished && !other.finished)) byKey.set(t.key, t)
  }
  return [...byKey.values()]
}

/**
 * Days in a row with at least one finished task. Today still being open does not end it:
 * the run then counts up to yesterday and grows by one when today's first task is done.
 */
export function streak(trees: Pick<Tree, "day" | "finished">[], today: string): { days: number; today: boolean; since: string | null } {
  const lit = new Set(trees.filter((t) => t.finished).map((t) => t.day))
  const done = lit.has(today)
  let day = done ? today : addDays(today, -1)
  let days = 0
  while (lit.has(day)) {
    days++
    day = addDays(day, -1)
  }
  return { days, today: done, since: days ? addDays(day, 1) : null }
}

export const water = (t: Tree, today: string): Tree =>
  t.wateredOn === today ? t : { ...t, waterings: t.waterings + 1, wateredOn: today }

// ---- rows ----

const plain = (items: readonly { plain_text?: string; text?: { content: string } | null }[]) =>
  items.map((t) => t.plain_text ?? t.text?.content ?? "").join("")

export function treeFromPage(data: NotionPageData): Tree | null {
  const p = (key: string) => data.getPropertyByKey(key)
  const num = (key: string) => {
    const v = p(key)
    return v?.type === "number" ? v.number : null
  }
  const date = (key: string) => {
    const v = p(key)
    return v?.type === "date" && v.date?.start ? readDateTime(v.date.start) : null
  }
  const name = p("name"), key = p("key"), species = p("species"), finished = p("finished"), task = p("task")
  const planted = date("planted")
  if (!planted) return null
  const kind = species?.type === "select" ? species.select?.name : null
  const text = key?.type === "rich_text" ? plain(key.rich_text) : ""
  return {
    page: data.pageKey,
    key: text || data.pageKey,
    name: (name?.type === "title" ? plain(name.title) : "") || "Untitled",
    species: SPECIES.find((s) => s === kind) ?? "Veilwood",
    seed: num("seed") ?? seedFrom(data.pageKey),
    day: planted.day,
    time: planted.time,
    minutes: num("minutes") ?? 0,
    growth: clamp01(num("growth") ?? 1),
    finished: finished?.type === "checkbox" ? Boolean(finished.checkbox) : true,
    waterings: num("waterings") ?? 0,
    wateredOn: date("wateredOn")?.day ?? null,
    task: task?.type === "relation" ? (task.relation[0]?.id ?? null) : null,
  }
}

export function treeProperties(t: Tree): NotionPagePropertyInputMap {
  return {
    name: { type: "title", title: [{ text: { content: t.name } }] },
    planted: { type: "date", date: t.time ? { start: `${t.day}T${t.time}:00`, time_zone: ZONE } : { start: t.day } },
    minutes: { type: "number", number: t.minutes },
    growth: { type: "number", number: t.growth },
    finished: { type: "checkbox", checkbox: t.finished },
    species: { type: "select", select: { name: t.species } },
    seed: { type: "number", number: t.seed },
    key: { type: "rich_text", rich_text: [{ text: { content: t.key } }] },
    ...(t.task ? { task: { type: "relation", relation: [{ id: t.task }] } } : {}),
  } as NotionPagePropertyInputMap
}

export const waterProperties = (t: Tree): NotionPagePropertyInputMap => ({
  waterings: { type: "number", number: t.waterings },
  wateredOn: { type: "date", date: t.wateredOn ? { start: t.wateredOn } : null },
})
