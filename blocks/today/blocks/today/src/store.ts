// Live rows from Notion plus the changes still on their way there.
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { createPage, type NotionPage } from "@notionhq/custom-blocks/pages"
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
      filter: { and: [{ key: "status", status: { doesNotEqual: "Done" } }, { key: "day", date: { onOrBefore: today } }] },
      sorts: [{ key: "order", direction: "ascending" }],
    }),
    { limit: LIMIT },
  )
  // One day of slack on the server filter; isOnToday() decides in the local zone.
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

  // Hand back to the live row as soon as it carries our change, or after a short grace
  // period, so an edit made in the table is never hidden behind our copy.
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
    setPending((cur) => (cur[task.key] === mine ? { ...cur, [task.key]: { ...mine, savedAt: Date.now() } } : cur))
    if (patch.status === "Done") {
      const row = await page.get()
      if (row.status === "success") return { ok: true, task: fromPage(task.key, row.data) }
    }
    return { ok: true, task: mine.task }
  }, [])

  const add = useCallback(async (title: string, order: number): Promise<{ ok: true } | { ok: false; message: string }> => {
    const result = await createPage({
      parent: { type: "data_source_key", dataSourceKey: "tasks" },
      properties: {
        title: { type: "title", title: [{ text: { content: title } }] },
        status: { type: "status", status: { name: "Not started" } },
        day: { type: "date", date: { start: today } },
        order: { type: "number", number: order },
        focusedMinutes: { type: "number", number: 0 },
      },
    })
    if (result.status === "error") return { ok: false, message: explain(result.error.code) }
    return { ok: true }
  }, [today])

  const failure = open.status === "error" ? open.error : done.status === "error" ? done.error : null
  return {
    tasks,
    save,
    add,
    loading: [open, done].some((q) => q.status === "loading" && q.items.length === 0),
    failure: failure && explain(failure.code),
    truncated: [open, done].some((q) => q.hasMore) ? LIMIT : null,
  }
}

const omit = (cur: Record<string, Pending>, key: string) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== key))

function explain(code: string): string {
  if (code === "permission_denied" || code === "data_source_inaccessible") return "You need edit access to the Tasks database."
  if (code === "request_timeout") return "Notion took too long to answer."
  return "Notion didn’t accept that change."
}
