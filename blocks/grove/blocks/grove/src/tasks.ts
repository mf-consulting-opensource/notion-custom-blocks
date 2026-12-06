// Today's tasks: live rows plus the changes still on their way to Notion.
// Same rows and same rules as the Today block, so a session started there continues here.
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { yesterday } from "./dates.ts"
import { fromPage, isOnToday, reflects, toProperties, type Patch, type Task } from "./task.ts"

const LIMIT = 200
const source = NotionDataSource.fromKey("tasks")
/** After a confirmed save, how long to keep our copy if the live rows have not caught up. */
const GRACE_MS = 5000

type Pending = { task: Task; patch: Patch; savedAt: number | null }
export type SaveResult = { ok: true; task: Task } | { ok: false; message: string }

export function useTasks(today: string) {
  const open = useQuerySubscription(
    source.createQuery({
      filter: { and: [{ key: "status", status: { does_not_equal: "Done" } }, { key: "day", date: { on_or_before: today } }] },
      sorts: [{ key: "order", direction: "ascending" }],
    }),
    { limit: LIMIT },
  )
  // One day of slack on the server filter; isOnToday() decides in the local zone.
  const done = useQuerySubscription(
    source.createQuery({
      filter: { and: [{ key: "status", status: { equals: "Done" } }, { key: "completedAt", date: { on_or_after: yesterday(today) } }] },
      sorts: [{ key: "order", direction: "ascending" }],
    }),
    { limit: LIMIT },
  )

  const [pending, setPending] = useState<Record<string, Pending>>({})
  const pages = useRef(new Map<string, NotionPage>())
  const rows = new Map<string, Task>()
  for (const q of [open, done]) {
    if (q.status !== "success") continue
    for (const item of q.value.items) {
      pages.current.set(item.page.getKey(), item.page)
      rows.set(item.page.getKey(), fromPage(item.data))
    }
  }

  // Hand back to the live row as soon as it carries our change, or after a short grace
  // period, so an edit made in the table is never hidden behind our copy.
  useEffect(() => {
    const landed = Object.entries(pending).filter(([key, p]) => {
      if (p.savedAt === null) return false
      const row = rows.get(key)
      return (row && reflects(row, p.patch)) || Date.now() - p.savedAt > GRACE_MS
    })
    if (landed.length) setPending((cur) => Object.fromEntries(Object.entries(cur).filter(([k, p]) => !landed.some(([lk, lp]) => lk === k && lp === p))))
    else if (Object.values(pending).some((p) => p.savedAt !== null)) {
      const t = setTimeout(() => setPending((cur) => ({ ...cur })), GRACE_MS)
      return () => clearTimeout(t)
    }
  })

  for (const [key, p] of Object.entries(pending)) rows.set(key, p.task)
  const tasks = [...rows.values()].filter((t) => isOnToday(t, today)).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))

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
    const saved = fromPage(result.page)
    setPending((cur) => (cur[task.key] === mine ? { ...cur, [task.key]: { task: { ...task, ...patch }, patch, savedAt: Date.now() } } : cur))
    return { ok: true, task: saved }
  }, [])

  const failure = open.status === "error" ? open.error : done.status === "error" ? done.error : null
  return {
    tasks,
    save,
    loading: open.status === "loading" || done.status === "loading",
    failure: failure && explain(failure.code),
    truncated: [open, done].some((q) => q.status === "success" && q.value.hasMore) ? LIMIT : null,
  }
}

const omit = (cur: Record<string, Pending>, key: string) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== key))

export function explain(code: string): string {
  if (code === "permission_denied" || code === "data_source_inaccessible") return "You need edit access to this database."
  if (code === "request_timeout") return "Notion took too long to answer."
  return "Notion didn’t accept that change."
}
