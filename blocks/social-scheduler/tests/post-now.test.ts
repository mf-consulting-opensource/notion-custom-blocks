// Post now in Write's dock, rendered to HTML (no DOM here).
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

// The host SDK only runs inside Notion (it pulls CSS and a host bridge): stand-ins for what Write reaches.
vi.mock("@notionhq/custom-blocks/react", () => ({ useQuerySubscription: () => ({ status: "loading", items: [], hasMore: false }), useTheme: () => "light" }))
vi.mock("@notionhq/custom-blocks/data-sources", () => ({ NotionDataSource: { fromKey: () => ({ createQuery: () => ({}) }) } }))
vi.mock("@notionhq/custom-blocks/pages", () => ({ createPage: async () => ({}) }))
vi.mock("@notionhq/custom-blocks/navigation", () => ({ openPage: async () => {}, openExternalUrl: async () => {} }))
import { postingNow, type Post } from "../blocks/scheduler/src/data.ts"
import { PostNowButton, Write, type WriteProps } from "../blocks/scheduler/src/Write.tsx"

const NOW = new Date("2026-12-01T09:00:00.000Z")
const SLOT = "2026-12-01T08:45:00.000Z"

function post(fields: Partial<Post> = {}): Post {
  return {
    key: "p1", ref: null as never, title: "Hook", text: "A post about agents.", status: "draft", deferred: false, pendingAction: null,
    sendStatus: null, queueId: null, scheduledFor: null, scheduleMode: null, requestedTime: null,
    request: null, error: null, media: [], signalIds: [], socialCutIds: [], publishedAt: null, url: null,
    metrics: { impressions: null, reactions: null, comments: null, reach: null, engagementRate: null, videoViews: null },
    metricsAsOf: null, lastEdited: "2026-12-01T08:59:00.000Z", created: null, account: "Personal", ...fields,
  }
}

const noop = () => {}
function render(p: Post | null, text = p?.text ?? "") {
  const props: WriteProps = {
    now: NOW, post: p, text, intendedAt: null, signal: null, cut: null, drafts: p?.status === "draft" ? [p] : [], queued: p && (p.status === "sending" || p.status === "scheduled") ? [p] : [], failed: p?.status === "failed" ? [p] : [],
    saving: false, view: "desktop", slot: SLOT, fresh: null, panel: null,
    onText: noop, onOpen: noop, onNew: noop, onNext: noop, onPostNow: async () => true, onPick: noop, onMedia: noop, onView: noop,
    onUndo: noop, onUnschedule: noop, onRetry: noop, editing: false, onEdit: noop, onCommitEdit: noop, onCancelEdit: noop,
    onDelete: noop, onWeek: noop, onPublished: noop, onTogglePanel: null, textareaRef: { current: null },
  }
  return renderToStaticMarkup(createElement(Write, props))
}
const buttons = (html: string) => [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map((m) => ({ attrs: m[1]!, label: m[2]!.replace(/<[^>]+>/g, "").trim() }))
const dockButtons = (html: string) => buttons(html.slice(html.indexOf('class="dockin"')))

describe("Write dock: Post now", () => {
  it("sits between Pick time and Next slot on a draft, enabled", () => {
    const bs = dockButtons(render(post()))
    expect(bs.map((b) => b.label)).toEqual(["Pick time ⇧⌘↵", "Post now", expect.stringMatching(/^Next slot · /)])
    expect(bs[1]!.attrs).not.toContain("disabled")
  })

  it("is disabled on an empty draft", () => {
    const b = dockButtons(render(post({ text: "" }), "")).find((x) => x.label === "Post now")!
    expect(b.attrs).toContain("disabled")
  })

  it("is disabled on a failed post the queue still holds (that one goes out through Retry now)", () => {
    const html = render(post({ status: "failed", sendStatus: "Error", queueId: "b1", error: "LinkedIn token expired" }))
    expect(dockButtons(html).find((x) => x.label === "Post now")!.attrs).toContain("disabled")
    expect(buttons(html).some((x) => x.label === "Retry now")).toBe(true)
  })

  it("shows the sending state while the request waits for the publisher", () => {
    const p = post({ status: "sending", sendStatus: "Sending", scheduleMode: "Now" })
    expect(postingNow(p)).toBe(true)
    const html = render(p)
    expect(html).toContain("Simulating the post…")
    expect(dockButtons(html).map((b) => b.label)).toEqual(["Simulating the post…"])
  })

  it("once the queue has it, says it is going out and offers nothing to undo, move or edit", () => {
    const html = render(post({ status: "sending", sendStatus: "Scheduled", queueId: "b1", scheduleMode: "Now", scheduledFor: "2026-12-01T08:59:30.000Z" }))
    expect(html).toContain("Simulating the post now")
    expect(html).toContain("b1")
    const labels = buttons(html).map((b) => b.label)
    for (const gone of ["Undo", "Back to draft", "Change time", "Post now"]) expect(labels.join("|")).not.toContain(gone)
    expect(html).not.toContain('aria-label="Edit text"')
    expect(html).not.toContain('aria-label="Delete"')
  })

  it("leaves the queue and exact-time receipts as they were", () => {
    const html = render(post({ status: "scheduled", sendStatus: "Scheduled", queueId: "b2", scheduleMode: "Next slot", scheduledFor: "2026-12-02T08:45:00.000Z" }))
    expect(html).toContain("Simulated receipt")
    expect(buttons(html).map((b) => b.label)).toContain("Back to draft")
  })

  it("the button alone: idle label and disabled state", () => {
    expect(renderToStaticMarkup(createElement(PostNowButton, { disabled: false, onConfirm: async () => true }))).toContain(">Post now<")
    expect(renderToStaticMarkup(createElement(PostNowButton, { disabled: true, onConfirm: async () => true }))).toContain("disabled")
  })
})
