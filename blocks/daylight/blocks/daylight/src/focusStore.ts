// Today's focus row: read live, written once per day. Writes run one after another, so two quick
// choices update the row the first one created instead of making a second.
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { createPage } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useCallback, useRef, useState } from "react"
import { focusFor, focusFromPage, focusProperties, type Focus } from "./focus.ts"
import type { Task } from "./task.ts"
import { explain } from "./tasks.ts"

const source = NotionDataSource.fromKey("focus")

export function useFocus(today: string) {
  const live = useQuerySubscription(source.createQuery({ filter: { key: "dayKey", richText: { equals: today } } }), { limit: 10 })
  const rows = live.status === "error" ? [] : live.items.map((i) => focusFromPage(i.page.target.pageId, i.data)).filter((f): f is Focus => f !== null)
  const [mine, setMine] = useState<Focus | null>(null)
  const made = useRef(new Map<string, string>())
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const [error, setError] = useState<string | null>(null)

  const stored = focusFor(rows, today)
  // Our choice shows until the live row carries it.
  const settled = mine && stored && stored.task?.replace(/-/g, "") === mine.task?.replace(/-/g, "")
  const focus = mine && mine.day === today && !settled ? { ...mine, page: stored?.page ?? mine.page } : stored

  const choose = useCallback(
    (task: Task) => {
      const now = new Date()
      setError(null)
      setMine({ page: null, day: today, task: task.key, title: task.title, setAt: now.toISOString() })
      const run = async () => {
        const page = made.current.get(today) ?? stored?.page ?? null
        const properties = focusProperties(today, task, now)
        if (page) {
          const r = await source.page(page).updateByKey({ properties })
          if (r.status === "error") throw new Error(explain(r.error.code))
        } else {
          const r = await createPage({ parent: { type: "data_source_key", dataSourceKey: "focus" }, properties })
          if (r.status === "error") throw new Error(explain(r.error.code))
          made.current.set(today, r.page.target.pageId)
        }
      }
      const p = queue.current.then(run, run)
      queue.current = p.catch(() => {})
      p.catch((e: Error) => {
        setMine(null)
        setError(e.message)
      })
    },
    [today, stored?.page],
  )

  return { focus, choose, error, loading: live.status === "loading" && live.items.length === 0, failure: live.status === "error" ? explain(live.error.code) : null }
}
