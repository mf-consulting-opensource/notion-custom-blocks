// Block data layer: live queries over Posts, Signals, Cuts and Mentions, row mapping,
// and the writes the block is allowed to make. The block never calls a publisher: it
// writes a Send Request to the row, and whatever publishes (here the simulated
// publisher, SimulatedPublisher.tsx) writes the result back to the row. The live query
// re-renders it.

import { AUTHOR } from "./author.ts"
import { TZ } from "./time.ts"
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { createPage, type NotionPage, type NotionPageData, type PageTarget } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useRef } from "react"
import { entityFrom, KIND_LABEL, type MentionEntity } from "./lib/mentions.ts"
import type { CutFacts } from "./lib/cut-list.ts"
import { richText } from "./lib/rich-text.ts"
import { newRequest, parseRequest, type RequestAction, type SendRequest } from "./lib/request.ts"

export type RowPage = NotionPage<Extract<PageTarget, { pageId: string }>>

export type UiStatus = "draft" | "sending" | "scheduled" | "published" | "failed"
export type MediaItem = { name: string; url: string; kind: "image" | "video" | "document" } | { name: string; kind: "unavailable" }

export type Post = {
  key: string
  ref: RowPage
  title: string
  text: string
  /** The block acts only on `Personal` rows; other accounts can appear through the Send Status query. */
  account?: string | null
  status: UiStatus
  deferred: boolean
  pendingAction: RequestAction | null
  sendStatus: string | null
  queueId: string | null
  scheduledFor: string | null
  scheduleMode: string | null
  requestedTime: string | null
  request: SendRequest | null
  error: string | null
  media: MediaItem[]
  signalIds: string[]
  socialCutIds: string[]
  publishedAt: string | null
  url: string | null
  metrics: { impressions: number | null; reactions: number | null; comments: number | null; reach: number | null; engagementRate: number | null; videoViews: number | null }
  metricsAsOf: string | null
  lastEdited: string
  created: string | null
}

/** A row of Cuts (read-only here, but for its LinkedIn Posts relation). */
export type Cut = CutFacts & {
  ref: RowPage
  name: string
  start: number | null
  length: number | null
  frame: string | null
  summary: string
  source: string | null
  lens: string | null
  cutFile: string | null
}

export type Signal = {
  key: string
  ref: RowPage
  title: string
  status: string
  capturedBy: string[]
  capturedDate: string | null
  sourceType: string | null
  notes: string
  sourceUrl: string | null
  created: string | null
}

/** Notion IDs arrive dashed (relations) or plain (page keys): compare them in one form. */
export const nid = (id: string) => id.replace(/-/g, "").toLowerCase()

type Prop = ReturnType<NotionPageData["getPropertyByKey"]>
const text = (p: Prop): string => {
  if (!p || p.restricted) return ""
  if (p.type === "title") return p.title.map((t) => t.plainText).join("")
  if (p.type === "rich_text") return p.richText.map((t) => t.plainText).join("")
  return ""
}
const option = (p: Prop): string | null => (p?.type === "select" ? (p.select?.name ?? null) : p?.type === "status" ? (p.status?.name ?? null) : null)
const date = (p: Prop): string | null => (p?.type === "date" ? (p.date?.start ?? null) : null)
const num = (p: Prop): number | null => (p?.type === "number" && typeof p.number === "number" ? p.number : null)
const ids = (p: Prop): string[] => (p?.type === "relation" ? (p.relation ?? []).map((r) => nid(r.id)) : [])
const url = (p: Prop): string | null => (p?.type === "url" ? (p.url ?? null) : null)
const multi = (p: Prop): string[] => (p?.type === "multi_select" ? (p.multiSelect ?? []).map((o) => o.name ?? "") : [])

const kindOf = (name: string): Exclude<MediaItem["kind"], "unavailable"> => (/\.(mp4|mov|m4v|webm)$/i.test(name) ? "video" : /\.pdf$/i.test(name) ? "document" : "image")
function files(p: Prop): MediaItem[] {
  if (p?.type !== "files") return []
  return (p.files ?? []).map(f => f.type === "unavailable"
    ? { kind: "unavailable", name: f.name ?? "Attachment" }
    : { kind: kindOf(f.name), name: f.name, url: f.type === "file" ? f.file.url : f.external.url })
}

export function toPost(page: RowPage, d: NotionPageData): Post {
  const g = (k: string) => d.getPropertyByKey(k)
  const sendStatus = option(g("sendStatus"))
  const linkedinStatus = option(g("linkedinStatus"))
  const request = parseRequest(text(g("sendRequest")))
  const pendingAction = request && request.action !== "send" ? request.action : null
  let status: UiStatus =
    sendStatus === "Sent" || (linkedinStatus === "Published" && !sendStatus)
      ? "published"
      : sendStatus === "Error"
        ? "failed"
        : sendStatus === "Scheduled"
          ? "scheduled"
          : sendStatus === "Sending"
            ? "sending"
            : "draft"
  if (pendingAction && status !== "published") status = "sending"
  // A post-now the queue accepted is going out: nothing can move, edit or take it back, so it reads as sending until the publisher marks it sent.
  if (status === "scheduled" && option(g("scheduleMode")) === NOW) status = "sending"
  return {
    key: nid(page.target.pageId),
    ref: page,
    title: text(g("title")),
    text: text(g("content")),
    account: option(g("account")),
    status,
    deferred: Boolean(request?.deferred),
    pendingAction,
    sendStatus,
    queueId: text(g("queueId")) || null,
    scheduledFor: date(g("scheduledFor")),
    scheduleMode: option(g("scheduleMode")),
    requestedTime: date(g("requestedTime")),
    request,
    error: text(g("sendError")) || null,
    media: files(g("media")),
    signalIds: ids(g("signal")),
    socialCutIds: ids(g("socialCut")),
    publishedAt: date(g("date")),
    url: url(g("url")),
    metrics: {
      impressions: num(g("impressions")),
      reactions: num(g("reactions")),
      comments: num(g("comments")),
      reach: num(g("reach")),
      engagementRate: num(g("engagementRate")),
      videoViews: num(g("videoViews")),
    },
    metricsAsOf: date(g("metricsAsOf")),
    lastEdited: d.lastEditedTime ?? new Date(0).toISOString(),
    created: d.createdTime ?? null,
  }
}

function toSignal(page: RowPage, d: NotionPageData): Signal {
  const g = (k: string) => d.getPropertyByKey(k)
  return {
    key: nid(page.target.pageId),
    ref: page,
    title: text(g("title")),
    status: option(g("status")) ?? "Unprocessed",
    capturedBy: multi(g("capturedBy")),
    capturedDate: date(g("capturedDate")),
    sourceType: option(g("sourceType")),
    notes: text(g("notes")),
    sourceUrl: url(g("sourceUrl")),
    created: d.createdTime ?? null,
  }
}

function toCut(page: RowPage, d: NotionPageData): Cut {
  const g = (k: string) => d.getPropertyByKey(k)
  return {
    key: nid(page.target.pageId),
    ref: page,
    name: text(g("name")),
    status: option(g("status")),
    cutId: text(g("cutId")) || null,
    videoId: text(g("videoId")) || null,
    finalSha: text(g("finalSha")) || null,
    created: d.createdTime ?? null,
    postIds: ids(g("linkedinPosts")),
    start: num(g("start")),
    length: num(g("length")),
    frame: option(g("frame")),
    summary: text(g("summary")),
    source: url(g("source")),
    lens: option(g("lens")),
    cutFile: url(g("cutFile")),
  }
}

export type Loaded<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; items: T[] }

/**
 * The block's posts: personal drafts plus every row that has a Send Status. `refreshing` = a
 * query is reloading (its rows may be cleared meanwhile); `truncated` = a query hit its limit.
 * Either way the items aren't a complete snapshot.
 */
export type PostsLoad = Loaded<Post> & { refreshing?: boolean; truncated?: boolean; stale?: string }
type ReadyPosts = Extract<PostsLoad, { status: "ready" }>

/**
 * A failed refresh keeps the last good list (marked `stale` with Notion's message) instead of
 * emptying Write: Notion can fail a whole query when it can't load one row's file (seen right
 * after a post-now changed a row with an image; a reload fixed it).
 */
export function holdLastGood(last: ReadyPosts | null, next: PostsLoad): PostsLoad {
  return next.status === "error" && last ? { ...last, stale: next.message } : next
}

export function usePosts(): PostsLoad {
  const lastGood = useRef<ReadyPosts | null>(null)
  const result = queryPosts()
  if (result.status === "loading") lastGood.current = null
  if (result.status === "ready" && !result.refreshing) lastGood.current = result
  return holdLastGood(lastGood.current, result)
}

function queryPosts(): PostsLoad {
  const source = NotionDataSource.fromKey("posts")
  const drafts = useQuerySubscription(
    source.createQuery({
      filter: {
        and: [
          { key: "account", select: { equals: "Personal" } },
          { key: "linkedinStatus", status: { equals: "Draft" } },
        ],
      },
    }),
    { limit: 300 },
  )
  const sent = useQuerySubscription(
    source.createQuery({ filter: { key: "sendStatus", select: { isNotEmpty: true } }, sorts: [{ key: "scheduledFor", direction: "descending" }] }),
    { limit: 500 },
  )
  if (drafts.status === "error") return { status: "error", message: drafts.error.message }
  if (sent.status === "error") return { status: "error", message: sent.error.message }
  const refreshing = drafts.status === "loading" || sent.status === "loading"
  if ((drafts.status === "loading" && !drafts.items.length) || (sent.status === "loading" && !sent.items.length)) return { status: "loading" }
  const byKey = new Map<string, Post>()
  for (const item of [...drafts.items, ...sent.items]) byKey.set(nid(item.page.target.pageId), toPost(item.page, item.data))
  return { status: "ready", items: [...byKey.values()], refreshing, truncated: drafts.hasMore || sent.hasMore }
}

export function useSignals(): Loaded<Signal> {
  const q = useQuerySubscription(
    NotionDataSource.fromKey("signals").createQuery({ sorts: [{ key: "capturedDate", direction: "descending" }] }),
    { limit: 400 },
  )
  if (q.status === "error") return { status: "error", message: q.error.message }
  if (q.status === "loading" && !q.items.length) return { status: "loading" }
  return { status: "ready", items: q.items.map((i) => toSignal(i.page, i.data)) }
}

/** Every Cuts row: the Cuts tab lists Ready to Post, but staleness compares rows of any status. */
export function useCuts(): Loaded<Cut> & { truncated?: boolean } {
  // Unsorted (Cuts has no created-time property to sort by): past the limit the list is partial, so say so.
  const q = useQuerySubscription(NotionDataSource.fromKey("cuts").createQuery({}), { limit: 999 })
  if (q.status === "error") return { status: "error", message: q.error.message }
  if (q.status === "loading" && !q.items.length) return { status: "loading" }
  return { status: "ready", items: q.items.map((i) => toCut(i.page, i.data)), truncated: q.hasMore }
}

/* ---------------- writes ---------------- */

/** Notion takes ≤ 2,000 characters per rich-text run; posts go up to 3,000 (lib/rich-text.ts). */
const rich = (s: string) => ({ type: "rich_text" as const, richText: richText(s) })
const titleOf = (s: string) => {
  const first = s.split("\n").find((l) => l.trim()) ?? ""
  return first.length > 100 ? `${first.slice(0, 99)}…` : first
}
const fail = (r: { status: string; error?: { message: string } }) => {
  if (r.status === "error") throw new Error(r.error?.message ?? "Notion didn't save that")
}

/** A new personal draft; with `socialCutId` its Social Cut relation is set (the cut's video is the post's media). */
export async function createPost(opts: { text?: string; signalId?: string; socialCutId?: string }): Promise<RowPage> {
  const t = opts.text ?? ""
  const r = await createPage({
    parent: { type: "data_source_key", dataSourceKey: "posts" },
    properties: {
      title: { type: "title", title: [{ type: "text", text: { content: titleOf(t) || "New post" } }] },
      content: rich(t),
      account: { type: "select", select: { name: "Personal" } },
      linkedinStatus: { type: "status", status: { name: "Draft" } },
      writtenBy: { type: "select", select: { name: AUTHOR.first } },
      ...(opts.signalId ? { signal: { type: "relation", relation: [{ id: opts.signalId }] } } : {}),
      ...(opts.socialCutId ? { socialCut: { type: "relation", relation: [{ id: opts.socialCutId }] } } : {}),
    },
  })
  if (r.status === "error") throw new Error(r.error.message)
  return r.page
}

async function readPost(ref: RowPage): Promise<Post | null> {
  const read = await ref.get()
  if (read.status === "error") return null
  return toPost(ref, read.data)
}

/** Re-read the saved post so the editor can reconcile its local state. */
export async function saveText(ref: RowPage, value: string): Promise<Post | null> {
  const r = await ref.updateByKey({ properties: { content: rich(value), title: { type: "title", title: [{ type: "text", text: { content: titleOf(value) || "New post" } }] } } })
  if (r.status === "error") throw new Error(r.error.message)
  return readPost(ref)
}

export type When = { kind: "queue" } | { kind: "exact"; at: string } | { kind: "now" }

/** Schedule Mode `Now`: publish at once. */
export const NOW = "Now"
const modeOf = (when: When) => (when.kind === "queue" ? "Next slot" : when.kind === "now" ? NOW : "Exact time")
/** A post-now the queue holds or is being sent: the queue is publishing it (UI status `sending`). */
export const postingNow = (p: Post) => p.scheduleMode === NOW && p.status === "sending" && !p.pendingAction

/** `value` is the copy as confirmed on screen: written in the same update as the request, so the publisher can't read older text. */
/** `at` is when the button was pressed (a post-now's consent counts from it). */
export async function requestSend(ref: RowPage, when: When, value?: string, at: string = new Date().toISOString()): Promise<void> {
  fail(
    await ref.updateByKey({
      properties: {
        ...(value !== undefined ? { content: rich(value), title: { type: "title", title: [{ type: "text", text: { content: titleOf(value) || "New post" } }] } } : {}),
        scheduleMode: { type: "select", select: { name: modeOf(when) } },
        requestedTime: { type: "date", date: when.kind === "exact" ? { start: when.at } : null },
        sendRequest: rich(newRequest("send", at)),
        sendStatus: { type: "select", select: { name: "Sending" } },
        sendError: rich(""),
      },
    }),
  )
}

/** Returns the request's id, so the caller can tell its own request on the row from a later one. */
export async function requestAction(ref: RowPage, action: Exclude<RequestAction, "send">, when?: When): Promise<string> {
  const token = newRequest(action, new Date().toISOString())
  fail(
    await ref.updateByKey({
      properties: {
        ...(when
          ? {
              scheduleMode: { type: "select", select: { name: modeOf(when) } },
              requestedTime: { type: "date", date: when.kind === "exact" ? { start: when.at } : null },
            }
          : {}),
        sendRequest: rich(token),
      },
    }),
  )
  return parseRequest(token)!.id
}

/**
 * A queued post's new text, with an `edit` request: Content, title and request in one
 * write, so Notion holds the edit only together with the request to send it to the queue.
 */
export async function requestEdit(ref: RowPage, value: string): Promise<string> {
  const token = newRequest("edit", new Date().toISOString())
  fail(
    await ref.updateByKey({
      properties: {
        content: rich(value),
        title: { type: "title", title: [{ type: "text", text: { content: titleOf(value) || "New post" } }] },
        sendRequest: rich(token),
      },
    }),
  )
  return parseRequest(token)!.id
}

/** Delete = archive the post's row (needs the `page.archive` grant). Only for rows that are out of the queue. */
export async function archivePost(ref: RowPage): Promise<void> {
  fail(await ref.archive())
}

/** Undo a delete; returns the restored post from a fresh read (the live query needn't redeliver it). */
export async function unarchivePost(ref: RowPage): Promise<Post | null> {
  const r = await ref.unarchive()
  if (r.status === "error") throw new Error(r.error.message)
  return readPost(ref)
}

export async function createSignal(title: string): Promise<RowPage> {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date())
  const r = await createPage({
    parent: { type: "data_source_key", dataSourceKey: "signals" },
    properties: {
      title: { type: "title", title: [{ type: "text", text: { content: title } }] },
      status: { type: "status", status: { name: "Unprocessed" } },
      capturedBy: { type: "multi_select", multiSelect: [{ name: AUTHOR.first }] },
      sourceType: { type: "select", select: { name: "Manual" } },
      capturedDate: { type: "date", date: { start: today } },
    },
  })
  if (r.status === "error") throw new Error(r.error.message)
  return r.page
}

export async function setSignalStatus(ref: RowPage, status: string): Promise<void> {
  fail(await ref.updateByKey({ properties: { status: { type: "status", status: { name: status } } } }))
}

/* ---------------- mentions ---------------- */

/** The mention registry (Mentions), live; empty while loading or when it can't be read. */
export function useMentions(): MentionEntity[] {
  const q = useQuerySubscription(NotionDataSource.fromKey("mentions").createQuery({}), { limit: 500 })
  if (q.status === "error") return []
  return q.items.flatMap((i) => {
    const g = (k: string) => i.data.getPropertyByKey(k)
    const e = entityFrom({ name: text(g("name")), kind: option(g("kind")), urn: text(g("urn")), url: url(g("url")) })
    return e ? [e] : []
  })
}

/** Adds an entity to the registry (Write's "Add mention"; organizations by hand). */
export async function addMention(e: MentionEntity): Promise<void> {
  const r = await createPage({
    parent: { type: "data_source_key", dataSourceKey: "mentions" },
    properties: {
      name: { type: "title", title: [{ type: "text", text: { content: e.name } }] },
      kind: { type: "select", select: { name: KIND_LABEL[e.kind] } },
      urn: rich(e.urn),
      url: { type: "url", url: e.url || null },
    },
  })
  if (r.status === "error") throw new Error(r.error.message)
}
