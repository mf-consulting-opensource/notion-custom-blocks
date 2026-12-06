import { NotionDataSource, type DataSourceQueryItem } from "@notionhq/custom-blocks/data-sources"
import { createPage, type NotionPage } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { TIME_ZONE, zonedNow, progressOf, type Direction, type KrNumbers } from "./rollup"

/** The most a query can return. The default is 20, fewer than the key results here. */
const ALL = 999

export type Objective = { id: string; name: string; quarter: string }
export type KeyResult = KrNumbers & {
  id: string; page: NotionPage; name: string; unit: string; order: number
}
export type Checkin = { id: string; date: string; stamp: string; value: number | null; target: number | null; progress: number | null; note: string }

type Data = DataSourceQueryItem["data"]
const text = (d: Data, key: string) => {
  const v = d.getPropertyByKey(key)
  if (v?.type === "title") return v.title.map(t => t.plain_text).join("")
  return v?.type === "rich_text" ? v.rich_text.map(t => t.plain_text).join("") : ""
}
const number = (d: Data, key: string) => {
  const v = d.getPropertyByKey(key)
  return v?.type === "number" ? (v.number ?? null) : null
}
const option = (d: Data, key: string) => {
  const v = d.getPropertyByKey(key)
  return v?.type === "select" ? (v.select?.name ?? "") : ""
}
const start = (d: Data, key: string) => {
  const v = d.getPropertyByKey(key)
  return v?.type === "date" ? (v.date?.start ?? "") : ""
}
const sameId = (id: string | null) => id?.replace(/-/g, "").toLowerCase() ?? null

const objectivesQuery = NotionDataSource.fromKey("objectives").createQuery()

export type Plan =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "not-an-objective" }
  | { status: "ready"; objective: Objective; keyResults: KeyResult[]; complete: boolean; refreshError: string | null }

/** The objective whose page is open, and only its key results. */
export function usePlan(pageKey: string): Plan {
  const o = useQuerySubscription(objectivesQuery, { limit: ALL })
  const k = useQuerySubscription(
    NotionDataSource.fromKey("keyResults").createQuery({
      filter: { key: "objective", relation: { contains: pageKey } },
      sorts: [{ key: "order", direction: "ascending" }],
    }),
    { limit: ALL },
  )
  if (o.status === "error") return { status: "error", message: o.error.message }
  if (k.status === "error") return { status: "error", message: k.error.message }
  if (o.status === "loading" || k.status === "loading") return { status: "loading" }
  const row = o.value.items.find(({ page }) => sameId(page.getKey()) === sameId(pageKey))
  if ((o.value.isLoading && !row) || (k.value.isLoading && !k.value.items.length)) return { status: "loading" }
  const failed = o.value.error ?? k.value.error
  if (failed && (!row || !k.value.items.length)) return { status: "error", message: failed.message }
  if (!row) return { status: "not-an-objective" }
  return {
    status: "ready",
    complete: !k.value.hasMore,
    refreshError: failed?.message ?? null,
    objective: { id: sameId(row.page.getKey())!, name: text(row.data, "name") || "Untitled objective", quarter: option(row.data, "quarter") },
    keyResults: k.value.items.map(({ page, data: d }) => {
      const from = number(d, "start")
      const target = number(d, "target")
      const set = option(d, "direction")
      const direction: Direction = set ? (set.startsWith("Lower") ? "lower" : "higher") : from !== null && target !== null && target < from ? "lower" : "higher"
      return {
        id: sameId(page.getKey())!, page, name: text(d, "name") || "Untitled key result",
        unit: text(d, "unit"), order: number(d, "order") ?? 0, direction,
        start: from, target, actual: number(d, "actual"), weight: number(d, "weight"),
      }
    }),
  }
}

export type History = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; items: Checkin[]; complete: boolean }

export function useHistory(kr: KeyResult): History {
  const query = NotionDataSource.fromKey("checkins").createQuery({
    filter: { key: "keyResult", relation: { contains: kr.page.getKey() } },
    sorts: [{ key: "date", direction: "ascending" }],
  })
  const r = useQuerySubscription(query, { limit: ALL })
  if (r.status === "error") return { status: "error", message: r.error.message }
  if (r.status === "loading" || (r.value.isLoading && !r.value.items.length)) return { status: "loading" }
  return {
    status: "ready",
    complete: !r.value.hasMore,
    items: r.value.items.map(({ page, data: d }) => {
      const raw = start(d, "date")
      const at = raw.length > 10 ? zonedNow(new Date(raw)) : { date: raw, stamp: raw }
      return { id: page.getKey(), date: at.date, stamp: at.stamp, value: number(d, "value"), target: number(d, "target"), progress: number(d, "progress"), note: text(d, "note") }
    }),
  }
}

export type Draft = { actual: number; target: number; note: string; stamp: string }
type Outcome = { ok: true } | { ok: false; message: string }

/** Step 1: the key result row. Repeating it writes the same values. */
export async function saveKeyResult(kr: KeyResult, draft: Draft): Promise<Outcome> {
  const r = await kr.page.updateByKey({
    properties: {
      actual: { type: "number", number: draft.actual },
      target: { type: "number", number: draft.target },
      lastCheckin: { type: "date", date: { start: draft.stamp.slice(0, 10) } },
    },
  })
  return r.status === "success" ? { ok: true } : { ok: false, message: r.error.message }
}

/** Step 2: the history row. */
export async function saveCheckin(kr: KeyResult, draft: Draft): Promise<Outcome> {
  const r = await createPage({
    parent: { type: "data_source_key", dataSourceKey: "checkins" },
    properties: {
      name: { type: "title", title: [{ text: { content: `${kr.name}, ${draft.stamp.slice(5, 10)}` } }] },
      keyResult: { type: "relation", relation: [{ id: kr.page.getKey() }] },
      date: { type: "date", date: { start: draft.stamp, time_zone: TIME_ZONE } },
      value: { type: "number", number: draft.actual },
      target: { type: "number", number: draft.target },
      progress: { type: "number", number: progressOf({ ...kr, actual: draft.actual, target: draft.target }).progress },
      note: { type: "rich_text", rich_text: draft.note ? [{ text: { content: draft.note } }] : [] },
    },
  })
  return r.status === "success" ? { ok: true } : { ok: false, message: r.error.message }
}

/** A create that timed out may still have landed: look before writing a second one. */
export const alreadyWritten = (items: Checkin[], draft: Draft) =>
  items.some(c => c.stamp.slice(0, 16) === draft.stamp.slice(0, 16) && c.value === draft.actual && c.target === draft.target)
