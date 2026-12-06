import { openPage } from "@notionhq/custom-blocks/navigation"
import { createPage, NotionPage, type NotionPageData } from "@notionhq/custom-blocks/pages"
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useMemo } from "react"
import { toDay, toIso } from "./calendar.ts"
import { type Batch, type BatchState, chunkLines, decodeChanges, encodeChanges } from "./changes.ts"
import type { BatchesData, SlipIO, StatusIO, TasksData } from "./plan-data.ts"
import type { Dates, Status, Task } from "./schedule.ts"

const LIMIT = 999

function text(d: NotionPageData, key: string): string {
  const p = d.getPropertyByKey(key)
  const items = p?.type === "title" ? p.title : p?.type === "rich_text" ? p.rich_text : []
  return items.map((i) => i.plain_text ?? "").join("")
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

function toTask(d: NotionPageData): Task | null {
  const when = dates(d, "dates")
  if (!when) return null
  const milestone = d.getPropertyByKey("milestone")
  const deps = d.getPropertyByKey("dependsOn")
  const status = option(d, "status")
  return {
    id: d.pageKey,
    ref: text(d, "ref"),
    title: text(d, "title") || "Untitled",
    phase: option(d, "phase") || "No phase",
    owner: option(d, "owner"),
    status: (status === "Done" || status === "In progress" ? status : "Not started") satisfies Status,
    milestone: milestone?.type === "checkbox" && milestone.checkbox,
    dependsOn: deps?.type === "relation" ? deps.relation.map((r) => r.id) : [],
    notes: text(d, "notes"),
    ...when,
  }
}

function toBatch(d: NotionPageData): Batch {
  return {
    id: d.pageKey,
    title: text(d, "title"),
    state: (option(d, "state") || "Applied") as BatchState,
    loggedAt: d.createdTime ?? "",
    deliveryBefore: dates(d, "before")?.start ?? 0,
    deliveryAfter: dates(d, "after")?.start ?? 0,
    changes: decodeChanges(text(d, "snapshot")),
  }
}

export function useTasks(): TasksData {
  const rows = useQuerySubscription(NotionDataSource.fromKey("tasks").createQuery(), { limit: LIMIT })
  return useMemo(() => {
    if (rows.status === "error") return { status: "error", message: rows.error.message }
    if (rows.status !== "success") return { status: "loading" }
    const { items, error, isLoading, hasMore } = rows.value
    if (error && !items.length) return { status: "error", message: error.message }
    if (isLoading && !items.length) return { status: "loading" }
    const tasks: Task[] = []
    const undated: { id: string; title: string }[] = []
    for (const { data } of items) {
      const t = toTask(data)
      if (t) tasks.push(t)
      else undated.push({ id: data.pageKey, title: text(data, "title") || "Untitled" })
    }
    return { status: "ready", tasks, undated, incomplete: hasMore }
  }, [rows])
}

export function useBatches(): BatchesData {
  const log = useQuerySubscription(
    NotionDataSource.fromKey("changes").createQuery({ sorts: [{ key: "logged", direction: "descending" }] }),
    { limit: 30 },
  )
  return useMemo(() => {
    if (log.status === "error") return { status: "error", message: log.error.message }
    if (log.status !== "success") return { status: "loading" }
    const { items, error, isLoading } = log.value
    if (error && !items.length) return { status: "error", message: error.message }
    if (isLoading && !items.length) return { status: "loading" }
    return { status: "ready", batches: items.map((i) => toBatch(i.data)).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt)) }
  }, [log])
}

const day = (d: number) => ({ type: "date" as const, date: { start: toIso(d), end: null } })

/** Row references need their data source for `updateByKey`, so writes use the property IDs from a read. */
async function readRow(id: string): Promise<NotionPageData> {
  const r = await NotionPage.fromKey(id).get()
  if (r.status === "error") throw new Error(r.error.message)
  return r.page
}

/** Resolves a declared property key to the bound column's ID. */
async function propertyId(source: "tasks" | "changes", key: string): Promise<string> {
  const r = await NotionDataSource.fromKey(source).get()
  if (r.status === "error") throw new Error(r.error.message)
  const id = r.value.type === "available" ? r.value.propertyIdsByKey[key] : undefined
  if (!id) throw new Error(`The ${source} database has no column connected for "${key}".`)
  return id
}

export const notionIO: SlipIO & StatusIO = {
  async readDates(id) {
    const value = (await readRow(id)).getPropertyById(await propertyId("tasks", "dates"))
    if (value?.type !== "date" || !value.date?.start) return null
    const start = toDay(value.date.start)
    return { start, end: value.date.end ? toDay(value.date.end) : start }
  },
  async writeDates(id, d) {
    const r = await NotionPage.fromKey(id).updateById({
      properties: {
        [await propertyId("tasks", "dates")]: { type: "date", date: { start: toIso(d.start), end: d.end === d.start ? null : toIso(d.end) } },
      },
    })
    if (r.status === "error") throw new Error(r.error.message)
  },
  async createBatch(b) {
    const r = await createPage({
      parent: { type: "data_source_key", dataSourceKey: "changes" },
      properties: {
        title: { type: "title", title: [{ text: { content: b.title } }] },
        state: { type: "select", select: { name: b.state } },
        moved: { type: "number", number: b.changes.length },
        before: day(b.deliveryBefore),
        after: day(b.deliveryAfter),
        snapshot: { type: "rich_text", rich_text: chunkLines(encodeChanges(b.changes)).map((content) => ({ text: { content } })) },
      },
    })
    if (r.status === "error") throw new Error(r.error.message)
    return r.page.getKey()
  },
  async setBatchState(id, state) {
    const r = await NotionPage.fromKey(id).updateById({
      properties: { [await propertyId("changes", "state")]: { type: "select", select: { name: state } } },
    })
    if (r.status === "error") throw new Error(r.error.message)
  },
  async openRow(id) {
    const r = await openPage(id, { mode: "side_peek" })
    if (r.status === "error") throw new Error(r.error.message)
  },
  async setStatus(id, from, to) {
    const column = await propertyId("tasks", "status")
    const now = (await readRow(id)).getPropertyById(column)
    const current = (now?.type === "select" && now.select?.name) || "Not started"
    if (current !== from && current !== to) throw new Error(`Its status was changed to ${current} in the meantime.`)
    const r = await NotionPage.fromKey(id).updateById({ properties: { [column]: { type: "select", select: { name: to } } } })
    if (r.status === "error") throw new Error(r.error.message)
  },
}
