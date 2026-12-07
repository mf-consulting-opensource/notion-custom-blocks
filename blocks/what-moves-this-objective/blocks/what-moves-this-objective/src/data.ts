import { NotionDataSource, type DataSourceQueryItem } from "@notionhq/custom-blocks/data-sources"
import type { NotionRichTextItem } from "@notionhq/custom-blocks"
import { openPage } from "@notionhq/custom-blocks/navigation"
import { createPage, NotionPage } from "@notionhq/custom-blocks/pages"
import { sameId } from "./pageId"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { TIME_ZONE, zonedNow, progressOf, type Direction, type KrNumbers } from "./rollup"

/** The most a query can return. The default is 20, fewer than the key results here. */
const ALL = 999

export type Objective = { id: string; name: string; quarter: string }
export type KeyResult = KrNumbers & {
  id: string; page: NotionPage; name: string; unit: string; order: number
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
const start = (d: Data, key: string) => {
  const v = d.getPropertyByKey(key)
  return v?.type === "date" && !v.restricted ? (v.date?.start ?? "") : ""
}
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
  // A failed query keeps the last rows it read: show those with a notice, and fail only when there are none.
  const row = o.items.find(({ page }) => sameId(page.target.pageId) === sameId(pageKey))
  if ((o.status === "loading" && !row) || (k.status === "loading" && !k.items.length)) return { status: "loading" }
  const failed = o.error ?? k.error
  if (failed && (!row || !k.items.length)) return { status: "error", message: failed.message }
  if (!row) return { status: "not-an-objective" }
  return {
    status: "ready",
    complete: !k.hasMore,
    refreshError: failed?.message ?? null,
    objective: { id: sameId(row.page.target.pageId)!, name: text(row.data, "name") || "Untitled objective", quarter: option(row.data, "quarter") },
    keyResults: k.items.map(({ page, data: d }) => {
      const from = number(d, "start")
      const target = number(d, "target")
      const set = option(d, "direction")
      const direction: Direction = set ? (set.startsWith("Lower") ? "lower" : "higher") : from !== null && target !== null && target < from ? "lower" : "higher"
      return {
        id: sameId(page.target.pageId)!, page, name: text(d, "name") || "Untitled key result",
        unit: text(d, "unit"), order: number(d, "order") ?? 0, direction,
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
