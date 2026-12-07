import { openPage } from "@notionhq/custom-blocks/navigation"
import { createPage, NotionPage, type NotionPageData } from "@notionhq/custom-blocks/pages"
import { type DataSourceQueryItem, NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useMemo } from "react"
import { toDay, toIso } from "./calendar.ts"
import { type Batch, type BatchState, chunkLines, decodeChanges, encodeChanges } from "./changes.ts"
import type { BatchesData, SlipIO, StatusIO, TasksData } from "./plan-data.ts"
import type { Dates, Status, Task } from "./schedule.ts"

const LIMIT = 999

const tasksSource = NotionDataSource.fromKey("tasks")
const changesSource = NotionDataSource.fromKey("changes")

// Reads can be null (empty or unmapped column) or `restricted: true` (the viewer can't read the value).
// Both read as empty here, so a hidden column never crashes the plan.
function text(d: NotionPageData, key: string): string {
  const p = d.getPropertyByKey(key)
  const items = p?.type === "title" ? p.title : p?.type === "rich_text" ? p.richText : null
  return (items ?? []).map((i) => i.plainText ?? "").join("")
}
function option(d: NotionPageData, key: string): string {
  const p = d.getPropertyByKey(key)
  return (p?.type === "select" && p.select?.name) || ""
}
function dates(d: NotionPageData, key: string): Dates | null {
  const p = d.getPropertyByKey(key)
  if (p?.type !== "date" || !p.date?.start) return null
  const start = toDay(p.date.start)
  return { start, end: p.date.end ? toDay(p.date.end) : start }
}

function toTask({ page, data: d }: DataSourceQueryItem): Task | null {
  const when = dates(d, "dates")
  if (!when) return null
  const milestone = d.getPropertyByKey("milestone")
  const deps = d.getPropertyByKey("dependsOn")
  const status = option(d, "status")
  return {
    id: page.target.pageId,
    ref: text(d, "ref"),
    title: text(d, "title") || "Untitled",
    phase: option(d, "phase") || "No phase",
    owner: option(d, "owner"),
    status: (status === "Done" || status === "In progress" ? status : "Not started") satisfies Status,
    milestone: milestone?.type === "checkbox" && milestone.checkbox === true,
    dependsOn: deps?.type === "relation" ? (deps.relation ?? []).map((r) => r.id) : [],
    notes: text(d, "notes"),
    ...when,
  }
}

function toBatch({ page, data: d }: DataSourceQueryItem): Batch {
  return {
    id: page.target.pageId,
    title: text(d, "title"),
    state: (option(d, "state") || "Applied") as BatchState,
    loggedAt: d.createdTime ?? "",
    deliveryBefore: dates(d, "before")?.start ?? 0,
    deliveryAfter: dates(d, "after")?.start ?? 0,
    changes: decodeChanges(text(d, "snapshot")),
  }
}

export function useTasks(): TasksData {
  const rows = useQuerySubscription(tasksSource.createQuery(), { limit: LIMIT })
  return useMemo(() => {
    if (rows.status === "error") return { status: "error", message: rows.error.message }
    if (rows.status === "loading" && !rows.items.length) return { status: "loading" }
    if (rows.items.some(({ data }) => ["dates", "dependsOn", "status", "milestone"].some(key => data.getPropertyByKey(key)?.restricted))) {
      return { status: "error", message: "Some scheduling properties are restricted." }
    }
    const tasks: Task[] = []
    const undated: { id: string; title: string }[] = []
    for (const item of rows.items) {
      const t = toTask(item)
      if (t) tasks.push(t)
      else undated.push({ id: item.page.target.pageId, title: text(item.data, "title") || "Untitled" })
    }
    return { status: "ready", tasks, undated, incomplete: rows.hasMore }
  }, [rows])
}

export function useBatches(): BatchesData {
  const log = useQuerySubscription(
    changesSource.createQuery({ sorts: [{ key: "logged", direction: "descending" }] }),
    { limit: 30 },
  )
  return useMemo(() => {
    if (log.status === "error") return { status: "error", message: log.error.message }
    if (log.status === "loading" && !log.items.length) return { status: "loading" }
    if (log.items.some(({ data }) => ["state", "snapshot", "before", "after"].some(key => data.getPropertyByKey(key)?.restricted))) {
      return { status: "error", message: "Some change log properties are restricted." }
    }
    const batches = log.items.map(toBatch).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
    return { status: "ready", batches }
  }, [log])
}

const day = (d: number) => ({ type: "date" as const, date: { start: toIso(d), end: null } })

export const notionIO: SlipIO & StatusIO = {
  async readDates(id) {
    const r = await tasksSource.page(id).get()
    if (r.status === "error") throw new Error(r.error.message)
    return dates(r.data, "dates")
  },
  async writeDates(id, d) {
    const r = await tasksSource.page(id).updateByKey({
      properties: { dates: { type: "date", date: { start: toIso(d.start), end: d.end === d.start ? null : toIso(d.end) } } },
    })
    if (r.status === "error") throw new Error(r.error.message)
  },
  async createBatch(b) {
    const r = await createPage({
      parent: changesSource,
      properties: {
        title: { type: "title", title: [{ text: { content: b.title } }] },
        state: { type: "select", select: { name: b.state } },
        moved: { type: "number", number: b.changes.length },
        before: day(b.deliveryBefore),
        after: day(b.deliveryAfter),
        snapshot: { type: "rich_text", richText: chunkLines(encodeChanges(b.changes)).map((content) => ({ text: { content } })) },
      },
    })
    if (r.status === "error") throw new Error(r.error.message)
    return r.page.target.pageId
  },
  async setBatchState(id, state) {
    const r = await changesSource.page(id).updateByKey({
      properties: { state: { type: "select", select: { name: state } } },
    })
    if (r.status === "error") throw new Error(r.error.message)
  },
  async openRow(id) {
    const r = await openPage(NotionPage.fromId(id), { mode: "side_peek" })
    if (r.status === "error") throw new Error(r.error.message)
  },
  async setStatus(id, from, to) {
    const page = tasksSource.page(id)
    const read = await page.get()
    if (read.status === "error") throw new Error(read.error.message)
    const value = read.data.getPropertyByKey("status")
    if (value?.type !== "select" || value.restricted) throw new Error("The Status property is unavailable.")
    const current = value.select?.name ?? "Not started"
    if (current === to) return
    if (current !== from) throw new Error(`Its status was changed to ${current} in the meantime.`)
    const write = await page.updateByKey({ properties: { status: { type: "select", select: { name: to } } } })
    if (write.status === "error") throw new Error(write.error.message)
  },
}
