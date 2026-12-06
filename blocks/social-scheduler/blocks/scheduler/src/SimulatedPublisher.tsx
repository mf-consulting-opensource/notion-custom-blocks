// Runs the simulated publisher beside the app. The work list is the rows themselves (a
// Send Request, or a queued time that has passed), so a reload or a closed page loses
// nothing: the next open copy picks it up.
import type { NotionPagePropertyInputMap } from "@notionhq/custom-blocks/pages"
import { useEffect, useRef, useState } from "react"
import { toPost, usePosts, type Post } from "./data.ts"
import { needsWork, simulate, type RowPatch } from "./simulate.ts"

/** Long enough to see "Sending…", short enough not to wait for it. */
export const DELAY_MS = 1400
const RETRY_MS = 3000

const rich = (s: string) => ({ type: "rich_text" as const, rich_text: s ? [{ type: "text" as const, text: { content: s } }] : [] })
const select = (name: string) => ({ type: "select" as const, select: { name } })
const date = (start: string | null) => ({ type: "date" as const, date: start ? { start } : null })

export function toProperties(p: RowPatch): NotionPagePropertyInputMap {
  return {
    ...(p.sendStatus ? { sendStatus: select(p.sendStatus) } : {}),
    ...(p.linkedinStatus ? { linkedinStatus: { type: "status" as const, status: { name: p.linkedinStatus } } } : {}),
    ...(p.queueId !== undefined ? { queueId: rich(p.queueId) } : {}),
    ...(p.scheduledFor !== undefined ? { scheduledFor: date(p.scheduledFor) } : {}),
    ...(p.date !== undefined ? { date: date(p.date) } : {}),
    ...(p.sendRequest !== undefined ? { sendRequest: rich(p.sendRequest) } : {}),
    ...(p.sendError !== undefined ? { sendError: rich(p.sendError) } : {}),
    ...(p.receipt !== undefined ? { receipt: rich(p.receipt) } : {}),
  }
}

const job = (p: Post) => `${p.key}:${p.request?.id ?? `due@${p.scheduledFor}`}`
const queuedTime = (p: Post) => (p.sendStatus === "Scheduled" && p.scheduledFor ? [p.scheduledFor] : [])

/** `onReceipt` hears about every post this copy just queued (the Week screen brings it into view). */
export function SimulatedPublisher({ onReceipt }: { onReceipt: (key: string) => void }) {
  const q = usePosts()
  const posts = q.status === "ready" ? q.items : null
  const latest = useRef<Post[]>([])
  if (posts) latest.current = posts
  const started = useRef(new Set<string>())
  const chain = useRef<Promise<void>>(Promise.resolve())
  /** Times given out by this copy that the live query may not show yet. */
  const given = useRef(new Map<string, string>())
  const [tick, setTick] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 10_000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (!posts) return
    const now = new Date().toISOString()
    for (const p of posts) {
      const id = job(p)
      if (!needsWork(p, now) || started.current.has(id)) continue
      started.current.add(id)
      const wait = new Promise((r) => setTimeout(r, DELAY_MS))
      // One after another, so two posts queued together never get the same slot.
      chain.current = chain.current.then(async () => {
        await wait
        try {
          // The row as it is now: another open copy may have answered already.
          const fresh = await p.ref.get()
          if (fresh.status !== "success") throw new Error(fresh.error.message)
          const row = toPost(p.ref, fresh.page)
          if (job(row) !== id) return
          const taken = latest.current.filter((o) => o.key !== p.key).flatMap((o) => [...queuedTime(o), ...(given.current.get(o.key) ? [given.current.get(o.key)!] : [])])
          const patch = simulate(row, taken, new Date().toISOString())
          if (!patch) return
          const saved = await p.ref.updateByKey({ properties: toProperties(patch) })
          if (saved.status === "error") throw new Error(saved.error.message)
          if (patch.sendStatus === "Scheduled" && patch.scheduledFor) {
            given.current.set(p.key, patch.scheduledFor)
            // A post that only moved is already on screen: no jump to it.
            if (row.sendStatus !== "Scheduled") onReceipt(p.key)
          } else if (patch.sendStatus) given.current.delete(p.key)
          setProblem(null)
        } catch (err) {
          setProblem((err as Error).message)
          setTimeout(() => {
            started.current.delete(id)
            setTick((n) => n + 1)
          }, RETRY_MS)
        }
      })
    }
  }, [posts, tick, onReceipt])

  return problem ? (
    <div className="sim-problem" role="alert"><b>Notion didn't save the simulated receipt.</b> Trying again. ({problem})</div>
  ) : null
}
