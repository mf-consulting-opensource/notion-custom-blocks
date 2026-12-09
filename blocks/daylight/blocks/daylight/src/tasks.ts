// Today's and this week's tasks: live rows plus our changes still on their way to Notion.
// Same rows and same completion rules as the Today block (see task.ts), so Today, Energy and Grove agree.
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { addDays, yesterday } from "./dates.ts"
import { WEEK_DAYS } from "./day.ts"
import { fromPage, reflects, toProperties, type Patch, type Task } from "./task.ts"

export const LIMIT = 100
const source = NotionDataSource.fromKey("tasks")
/** After a confirmed save, how long to keep our copy if the live rows have not caught up. */
const GRACE_MS = 5000

type Pending = { task: Task; patch: Patch; savedAt: number | null }
export type SaveResult = { ok: true; task: Task } | { ok: false; message: string }

export function useTasks(today: string) {
  const open = useQuerySubscription(
    source.createQuery({
      filter: { and: [{ key: "status", status: { doesNotEqual: "Done" } }, { key: "day", date: { onOrBefore: addDays(today, WEEK_DAYS) } }] },
      sorts: [{ key: "day", direction: "ascending" }, { key: "order", direction: "ascending" }],
    }),
    { limit: LIMIT },
  )
  // One day of slack on the server filter; plan() keeps only what was finished today in Berlin.
  const done = useQuerySubscription(
    source.createQuery({
      filter: { and: [{ key: "status", status: { equals: "Done" } }, { key: "completedAt", date: { onOrAfter: yesterday(today) } }] },
      sorts: [{ key: "order", direction: "ascending" }],
    }),
    { limit: LIMIT },
  )

  const [pending, setPending] = useState<Record<string, Pending>>({})
  const pages = useRef(new Map<string, NotionPage>())
  const liveRows = new Map<string, Task>()
  for (const q of [open, done]) {
    if (q.status === "error") continue
    for (const item of q.items) {
      const id = item.page.target.pageId
      pages.current.set(id, item.page)
      liveRows.set(id, fromPage(id, item.data))
    }
  }

  // Hand back to the live row as soon as it carries our change, or after a short grace period,
  // so an edit made in the table is never hidden behind our copy.
  useEffect(() => {
    const landed = Object.entries(pending).filter(([key, p]) => {
      if (p.savedAt === null) return false
      const row = liveRows.get(key)
      return (row && reflects(row, p.patch)) || Date.now() - p.savedAt > GRACE_MS
    })
    if (landed.length) setPending((cur) => Object.fromEntries(Object.entries(cur).filter(([k, p]) => !landed.some(([lk, lp]) => lk === k && lp === p))))
    else if (Object.values(pending).some((p) => p.savedAt !== null)) {
      const t = setTimeout(() => setPending((cur) => ({ ...cur })), GRACE_MS)
      return () => clearTimeout(t)
    }
  })

  const rows = new Map(liveRows)
  for (const [key, p] of Object.entries(pending)) rows.set(key, p.task)

  const save = useCallback(async (task: Task, patch: Patch): Promise<SaveResult> => {
    const page = pages.current.get(task.key)
    if (!page) return { ok: false, message: "This task is no longer in the list." }
    const mine: Pending = { task: { ...task, ...patch }, patch, savedAt: null }
    setPending((cur) => ({ ...cur, [task.key]: mine }))
    const result = await page.updateByKey({ properties: toProperties(patch) })
    if (result.status === "error") {
      setPending((cur) => (cur[task.key] === mine ? omit(cur, task.key) : cur))
      return { ok: false, message: explain(result.error.code) }
    }
    setPending((cur) => (cur[task.key] === mine ? { ...cur, [task.key]: { ...mine, savedAt: Date.now() } } : cur))
    return { ok: true, task: mine.task }
  }, [])

  /** The row as the query handed it over: opening it is covered by the Tasks grant, unlike a bare page ID. */
  const pageOf = useCallback((key: string) => pages.current.get(key) ?? null, [])

  const failure = open.status === "error" ? open.error : done.status === "error" ? done.error : null
  return {
    tasks: [...rows.values()],
    save,
    pageOf,
    saving: Object.values(pending).some((p) => p.savedAt === null),
    loading: [open, done].some((q) => q.status === "loading" && q.items.length === 0),
    failure: failure && explain(failure.code),
    truncated: [open, done].some((q) => q.hasMore),
  }
}

const omit = <T,>(cur: Record<string, T>, key: string) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== key))

export function explain(code: string): string {
  if (code === "permission_denied" || code === "data_source_inaccessible") return "You need edit access to this database."
  if (code === "grant_required") return "Daylight needs access to this database. Open Review access above."
  if (code === "request_timeout") return "Notion took too long to answer."
  return "Notion didn’t accept that change."
}
