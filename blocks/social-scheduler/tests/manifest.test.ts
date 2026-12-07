// The block reads properties by manifest key. If you rename or drop a key in
// src/manifest.ts, this test names the code that still reads it.
import { readFileSync } from "node:fs"
import { describe, expect, it, vi } from "vitest"
import { DATA_SOURCES } from "../src/manifest.ts"
import { toProperties } from "../blocks/scheduler/src/SimulatedPublisher.tsx"

vi.mock("@notionhq/custom-blocks/react", () => ({ useQuerySubscription: () => ({ status: "loading", items: [], hasMore: false }) }))
vi.mock("@notionhq/custom-blocks/data-sources", () => ({ NotionDataSource: {} }))
vi.mock("@notionhq/custom-blocks/pages", () => ({}))

const data = readFileSync(new URL("../blocks/scheduler/src/data.ts", import.meta.url), "utf8")
/** The `g("key")` reads inside one function of data.ts. */
const readsIn = (fn: string) => {
  const start = data.search(new RegExp(`function ${fn}\\b`))
  const body = data.slice(start, data.indexOf("\n}\n", start))
  return [...body.matchAll(/g\("([a-zA-Z]+)"\)/g)].map((m) => m[1]!)
}

describe("manifest", () => {
  it.each([
    ["toPost", "posts"],
    ["toSignal", "signals"],
    ["toCut", "cuts"],
    ["useMentions", "mentions"],
  ] as const)("declares every property %s reads", (fn, source) => {
    const keys = readsIn(fn)
    expect(keys.length).toBeGreaterThan(2)
    for (const k of keys) expect(DATA_SOURCES[source].properties, `${source}.${k}`).toHaveProperty(k)
  })
  it("declares every property the simulated publisher writes", () => {
    const all = toProperties({ sendStatus: "Sent", linkedinStatus: "Published", queueId: "x", scheduledFor: null, date: "2026-01-01", sendRequest: "", sendError: "", receipt: "" })
    for (const k of Object.keys(all)) expect(DATA_SOURCES.posts.properties, k).toHaveProperty(k)
  })
})
