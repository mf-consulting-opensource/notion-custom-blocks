import { NotionDataSource, type DataSourceQueryItem } from "@notionhq/custom-blocks/data-sources"
import type { NotionRichTextItem } from "@notionhq/custom-blocks"
import { openPage } from "@notionhq/custom-blocks/navigation"
import { createPage, NotionPage } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { TIME_ZONE, zonedNow, progressOf, type Direction, type KrNumbers } from "./rollup"

/** The most a query can return. The default is 20, fewer than the key results here. */
const ALL = 999

export type Objective = { id: string; name: string; owner: string; quarter: string; weight: number | null; order: number }
export type KeyResult = KrNumbers & {
  id: string; page: NotionPage; objectiveId: string | null; name: string; owner: string; unit: string; order: number
}
export type Checkin = { id: string; page: NotionPage; date: string; stamp: string; value: number | null; target: number | null; progress: number | null; note: string }

// Every read treats a missing, empty or restricted (`restricted: true`, value null) property as empty.
type Data = DataSourceQueryItem["data"]
const plain = (parts: NotionRichTextItem[] | null) => (parts ?? []).map(t => t.plainText ?? "").join("")
const text = (d: Data, key: string) => {
  const v = d.getPropertyByKey(key)
  if (!v || v.restricted) return ""
  if (v.type === "title") return plain(v.title)
  return v.type === "rich_text" ? plain(v.richText) : ""
}
const number = (d: Data, key: string) => {
  const v = d.getPropertyByKey(key)
  return v?.type === "number" && !v.restricted ? (v.number ?? null) : null
}
const option = (d: Data, key: string) => {
  const v = d.getPropertyByKey(key)
  return v?.type === "select" && !v.restricted ? (v.select?.name ?? "") : ""
}
const related = (d: Data, key: string) => {
  const v = d.getPropertyByKey(key)
  return v?.type === "relation" && !v.restricted ? (v.relation?.[0]?.id ?? null) : null
}
const start = (d: Data, key: string) => {
  const v = d.getPropertyByKey(key)
  return v?.type === "date" && !v.restricted ? (v.date?.start ?? "") : ""
}
const sameId = (id: string | null) => id?.replace(/-/g, "").toLowerCase() ?? null

const objectivesQuery = NotionDataSource.fromKey("objectives").createQuery({ sorts: [{ key: "order", direction: "ascending" }] })
const keyResultsQuery = NotionDataSource.fromKey("keyResults").createQuery({ sorts: [{ key: "order", direction: "ascending" }] })

export type Plan =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; objectives: Objective[]; keyResults: KeyResult[]; complete: boolean; refreshError: string | null }

export function usePlan(): Plan {
  const o = useQuerySubscription(objectivesQuery, { limit: ALL })
  const k = useQuerySubscription(keyResultsQuery, { limit: ALL })
  // A failed query keeps the last rows it read: show those with a notice, and fail only when there are none.
  if (o.status === "error" && !o.items.length) return { status: "error", message: o.error.message }
  if (k.status === "error" && !k.items.length) return { status: "error", message: k.error.message }
  if ((o.status === "loading" && !o.items.length) || (k.status === "loading" && !k.items.length)) return { status: "loading" }
  return {
    status: "ready",
    complete: !o.hasMore && !k.hasMore,
    refreshError: o.error?.message ?? k.error?.message ?? null,
    objectives: o.items.map(({ page, data: d }) => ({
      id: sameId(page.target.pageId)!, name: text(d, "name") || "Untitled objective", owner: text(d, "owner"),
      quarter: option(d, "quarter"), weight: number(d, "weight"), order: number(d, "order") ?? 0,
    })),
    keyResults: k.items.map(({ page, data: d }) => {
      const from = number(d, "start")
      const target = number(d, "target")
      const set = option(d, "direction")
      const direction: Direction = set ? (set.startsWith("Lower") ? "lower" : "higher") : from !== null && target !== null && target < from ? "lower" : "higher"
      return {
        id: sameId(page.target.pageId)!, page, objectiveId: sameId(related(d, "objective")), name: text(d, "name") || "Untitled key result",
        owner: text(d, "owner"), unit: text(d, "unit"), order: number(d, "order") ?? 0, direction,
        start: from, target, actual: number(d, "actual"), weight: number(d, "weight"),
      }
    }),
  }
}

export type History = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; items: Checkin[]; complete: boolean }

export function useHistory(kr: KeyResult): History {
  const query = NotionDataSource.fromKey("checkins").createQuery({
    filter: { key: "keyResult", relation: { contains: kr.page } },
    sorts: [{ key: "date", direction: "ascending" }],
  })
  const r = useQuerySubscription(query, { limit: ALL })
  if (r.status === "error" && !r.items.length) return { status: "error", message: r.error.message }
  if (r.status === "loading" && !r.items.length) return { status: "loading" }
  return {
    status: "ready",
    complete: !r.hasMore,
    items: r.items.map(({ page, data: d }) => {
      const raw = start(d, "date")
      const at = raw.length > 10 ? zonedNow(new Date(raw)) : { date: raw, stamp: raw }
      return { id: page.target.pageId, page, date: at.date, stamp: at.stamp, value: number(d, "value"), target: number(d, "target"), progress: number(d, "progress"), note: text(d, "note") }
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
      name: { type: "title", title: [{ plainText: `${kr.name}, ${draft.stamp.slice(5, 10)}` }] },
      keyResult: { type: "relation", relation: [kr.page] },
      date: { type: "date", date: { start: draft.stamp, timeZone: TIME_ZONE } },
      value: { type: "number", number: draft.actual },
      target: { type: "number", number: draft.target },
      progress: { type: "number", number: progressOf({ ...kr, actual: draft.actual, target: draft.target }).progress },
      note: { type: "rich_text", richText: draft.note ? [{ plainText: draft.note }] : [] },
    },
  })
  return r.status === "success" ? { ok: true } : { ok: false, message: r.error.message }
}

/** A create that timed out may still have landed: look before writing a second one. */
export const alreadyWritten = (items: Checkin[], draft: Draft) =>
  items.some(c => c.stamp.slice(0, 16) === draft.stamp.slice(0, 16) && c.value === draft.actual && c.target === draft.target)

/**
 * Opens a row in a side peek. Older hosts (protocol 12/13) cannot open a source-scoped reference, so open it by id.
 * Resolves to an error message, or null when Notion accepted the request.
 */
export async function openRow(page: NotionPage): Promise<string | null> {
  if (page.target.type !== "page_id" && page.target.type !== "data_source_descendant") return "This row has no page id."
  const r = await openPage(NotionPage.fromId(page.target.pageId), { mode: "side_peek" })
  return r.status === "error" ? r.error.message : null
}
