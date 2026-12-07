// The planted trees: live rows, plus the ones this block has just written.
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { createPage } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { treeFromPage, treeProperties, unique, water, waterProperties, type Tree } from "./grove.ts"
import { planter } from "./planting.ts"
import { explain } from "./tasks.ts"

const LIMIT = 999
const source = NotionDataSource.fromKey("grove")

class NotSaved extends Error {}

/** Asks Notion for one key, not our copy of it. Used before planting and after a failed write. */
function find(key: string): Promise<Tree | null> {
  return new Promise((resolve, reject) => {
    let stop = () => {}
    const end = (f: () => void) => {
      clearTimeout(timer)
      setTimeout(() => stop())
      f()
    }
    const timer = setTimeout(() => end(() => reject(new NotSaved(explain("request_timeout")))), 12000)
    stop = source.createQuery({ filter: { key: "key", richText: { equals: key } } }).subscribe({
      limit: 5,
      onSnapshot: (s) => {
        if (s.status === "loading") return
        if (s.status === "error") return end(() => reject(new NotSaved(explain(s.error.code))))
        end(() => resolve(unique(s.items.map((i) => treeFromPage(i.page.target.pageId, i.data)).filter((t) => t !== null))[0] ?? null))
      },
    })
  })
}

export function useTrees() {
  const live = useQuerySubscription(source.createQuery({ sorts: [{ key: "planted", direction: "descending" }] }), { limit: LIMIT })
  const [mine, setMine] = useState<Record<string, { tree: Tree; at: number }>>({})
  const rows = useMemo(
    () => unique(live.items.map((i) => treeFromPage(i.page.target.pageId, i.data)).filter((t) => t !== null)),
    [live.items],
  )

  // Our copy steps aside once the live rows have it, or after a few seconds.
  useEffect(() => {
    if (!Object.keys(mine).length) return
    const settle = () =>
      setMine((cur) => {
        const keep = Object.entries(cur).filter(([key, m]) => {
          const row = rows.find((r) => r.key === key)
          return !(row && row.growth === m.tree.growth && row.finished === m.tree.finished && row.waterings === m.tree.waterings) && Date.now() - m.at < 8000
        })
        return keep.length === Object.keys(cur).length ? cur : Object.fromEntries(keep)
      })
    settle()
    const t = setInterval(settle, 2000)
    return () => clearInterval(t)
  }, [rows, mine])

  const trees = useMemo(() => [...rows.filter((r) => !mine[r.key]), ...Object.values(mine).map((m) => m.tree)], [rows, mine])

  const plantOnce = useRef<ReturnType<typeof planter> | null>(null)
  plantOnce.current ??= planter({
    find,
    create: async (tree) => {
      const r = await createPage({ parent: { type: "data_source_key", dataSourceKey: "grove" }, properties: treeProperties(tree) })
      if (r.status === "error") throw new NotSaved(explain(r.error.code))
      return { ...tree, page: r.page.target.pageId }
    },
    update: async (page, tree) => {
      const r = await source.page(page).updateByKey({ properties: treeProperties(tree) })
      if (r.status === "error") throw new NotSaved(explain(r.error.code))
      return tree
    },
  })

  const plant = useCallback(async (tree: Tree): Promise<{ ok: true; tree: Tree } | { ok: false; message: string }> => {
    try {
      const saved = await plantOnce.current!(tree)
      setMine((cur) => ({ ...cur, [saved.key]: { tree: saved, at: Date.now() } }))
      return { ok: true, tree: saved }
    } catch (e) {
      return { ok: false, message: e instanceof NotSaved ? e.message : explain("") }
    }
  }, [])

  const give = useCallback(async (tree: Tree, today: string): Promise<{ ok: true } | { ok: false; message: string }> => {
    const next = water(tree, today)
    if (next === tree || !tree.page) return { ok: true }
    setMine((cur) => ({ ...cur, [tree.key]: { tree: next, at: Date.now() } }))
    const r = await source.page(tree.page).updateByKey({ properties: waterProperties(next) })
    if (r.status === "success") return { ok: true }
    setMine((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== tree.key)))
    return { ok: false, message: explain(r.error.code) }
  }, [])

  return { trees, plant, water: give, loading: live.status === "loading" && live.items.length === 0, failure: live.status === "error" ? explain(live.error.code) : null, truncated: live.hasMore }
}
