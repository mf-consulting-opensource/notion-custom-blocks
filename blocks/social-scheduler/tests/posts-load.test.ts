import { describe, expect, it, vi } from "vitest"

// The host SDK only runs inside Notion: stand-ins for what data.ts imports.
vi.mock("@notionhq/custom-blocks/react", () => ({ useQuerySubscription: () => ({ status: "loading", items: [], hasMore: false }) }))
vi.mock("@notionhq/custom-blocks/data-sources", () => ({ NotionDataSource: { fromKey: () => ({ createQuery: () => ({}) }) } }))
vi.mock("@notionhq/custom-blocks/pages", () => ({ createPage: async () => ({}) }))
import { holdLastGood, type PostsLoad } from "../blocks/scheduler/src/data.ts"

const ready = { status: "ready", items: [{ key: "p1" }], refreshing: false } as unknown as Extract<PostsLoad, { status: "ready" }>
const failed: PostsLoad = { status: "error", message: "Notion couldn't load the file named “a.png” from the property “Media”." }

describe("holdLastGood", () => {
  it("keeps the last good list when a refresh fails, and says so", () => {
    expect(holdLastGood(ready, failed)).toEqual({ ...ready, stale: failed.status === "error" ? failed.message : "" })
  })
  it("shows the error when there never was a good list", () => {
    expect(holdLastGood(null, failed)).toBe(failed)
  })
  it("a good refresh replaces the old list and clears the note", () => {
    const next = { ...ready, items: [] }
    expect(holdLastGood(ready, next)).toBe(next)
  })
})
