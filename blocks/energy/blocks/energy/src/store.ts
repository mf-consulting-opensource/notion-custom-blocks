// Live rows from Notion plus the Energy changes still on their way there.
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { yesterday } from "./dates.ts"
import type { Level } from "./day.ts"
import { energyInput, fromPage, isOnToday, type Task } from "./task.ts"

const LIMIT = 200
const source = NotionDataSource.fromKey("tasks")
/** After a confirmed save, how long to keep our copy if the live rows have not caught up. */
const GRACE_MS = 5000

type Pending = { energy: Level | null; savedAt: number | null }
export type SaveResult = { ok: true; energy: Level | null } | { ok: false; message: string }

export function useTasks(today: string) {
  // The same two queries as the Today block, so both show the same day.
  const open = useQuerySubscription(
    source.createQuery({
      filter: { and: [{ key: "status", status: { doesNotEqual: "Done" } }, { key: "day", date: { onOrBefore: today } }] },
      sorts: [{ key: "order", direction: "ascending" }],
    }),
    { limit: LIMIT },
  )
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

  // Hand back to the live row once it carries our change, or after a short grace period,
  // so an edit made in the native table is never hidden behind our copy.
  useEffect(() => {
    const landed = Object.entries(pending).filter(([key, p]) => p.savedAt !== null && (liveRows.get(key)?.energy === p.energy || Date.now() - p.savedAt > GRACE_MS))
    if (landed.length) setPending((cur) => Object.fromEntries(Object.entries(cur).filter(([k, p]) => !landed.some(([lk, lp]) => lk === k && lp === p))))
    else if (Object.values(pending).some((p) => p.savedAt !== null)) {
      const t = setTimeout(() => setPending((cur) => ({ ...cur })), GRACE_MS)
      return () => clearTimeout(t)
    }
  })

  const rows = new Map(liveRows)
  for (const [key, p] of Object.entries(pending)) {
    const row = liveRows.get(key)
    if (row) rows.set(key, { ...row, energy: p.energy })
  }
  const tasks = [...rows.values()].filter((t) => isOnToday(t, today)).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))

  const setEnergy = useCallback(async (key: string, energy: Level | null): Promise<SaveResult> => {
    const page = pages.current.get(key)
    if (!page) return { ok: false, message: "This task is no longer on today’s list." }
    const mine: Pending = { energy, savedAt: null }
    setPending((cur) => ({ ...cur, [key]: mine }))
    const result = await page.updateByKey({ properties: energyInput(energy) })
    if (result.status === "error") {
      setPending((cur) => (cur[key] === mine ? Object.fromEntries(Object.entries(cur).filter(([k]) => k !== key)) : cur))
      return { ok: false, message: explain(result.error.code) }
    }
    setPending((cur) => (cur[key] === mine ? { ...cur, [key]: { energy, savedAt: Date.now() } } : cur))
    return { ok: true, energy }
  }, [])

  const failure = open.status === "error" ? open.error : done.status === "error" ? done.error : null
  return {
    tasks,
    setEnergy,
    loading: [open, done].some((q) => q.status === "loading" && q.items.length === 0),
    failure: failure && explain(failure.code),
    truncated: [open, done].some((q) => q.hasMore) ? LIMIT : null,
  }
}

function explain(code: string): string {
  if (code === "permission_denied" || code === "data_source_inaccessible") return "You need edit access to the Tasks database."
  if (code === "request_timeout") return "Notion took too long to answer."
  return "Notion didn’t accept that change."
}
