import { openPage } from "@notionhq/custom-blocks/navigation"
import { createPage, NotionPage, type NotionPageData } from "@notionhq/custom-blocks/pages"
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useMemo } from "react"
import { toDay, toIso } from "./calendar.ts"
import { type Batch, type BatchState, chunkLines, decodeChanges, encodeChanges } from "./changes.ts"
import type { PlanData, PlanIO } from "./plan-data.ts"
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

export function useNotionPlan(): PlanData {
  const rows = useQuerySubscription(NotionDataSource.fromKey("tasks").createQuery(), { limit: LIMIT })
  const log = useQuerySubscription(
    NotionDataSource.fromKey("changes").createQuery({ sorts: [{ key: "logged", direction: "descending" }] }),
    { limit: 30 },
  )
  return useMemo(() => {
    for (const r of [rows, log]) if (r.status === "error") return { status: "error", message: r.error.message }
    if (rows.status !== "success" || log.status !== "success") return { status: "loading" }
    const error = rows.value.error ?? log.value.error
    if (error && !rows.value.items.length) return { status: "error", message: error.message }
    if (rows.value.isLoading && !rows.value.items.length) return { status: "loading" }
    const tasks: Task[] = []
    const undated: string[] = []
    for (const { data } of rows.value.items) {
      const t = toTask(data)
      if (t) tasks.push(t)
      else undated.push(text(data, "title") || "Untitled")
    }
    const batches = log.value.items.map((i) => toBatch(i.data)).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
    return { status: "ready", tasks, undated, batches, incomplete: rows.value.hasMore }
  }, [rows, log])
}

const day = (d: number) => ({ type: "date" as const, date: { start: toIso(d), end: null } })

/** Row references need their data source for `updateByKey`, so writes use the property IDs from a read. */
async function readRow(id: string): Promise<NotionPageData> {
  const r = await NotionPage.fromKey(id).get()
  if (r.status === "error") throw new Error(r.error.message)
  return r.page
}

export const makeNotionIO = (propertyId: (source: "tasks" | "changes", key: string) => Promise<string>): PlanIO => ({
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
})

/** Resolves a declared property key to the bound column's ID. */
export async function boundPropertyId(source: string, key: string): Promise<string> {
  const r = await NotionDataSource.fromKey(source).get()
  if (r.status === "error") throw new Error(r.error.message)
  const id = r.value.type === "available" ? r.value.propertyIdsByKey[key] : undefined
  if (!id) throw new Error(`The ${source} database has no column connected for "${key}".`)
  return id
}
