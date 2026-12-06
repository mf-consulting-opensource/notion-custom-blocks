// The planted trees: live rows, plus the ones this block has just written.
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { createPage, type NotionPage } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { treeFromPage, treeProperties, unique, water, waterProperties, type Tree } from "./grove.ts"
import { planter } from "./planting.ts"
import { explain } from "./tasks.ts"

const LIMIT = 999
const source = NotionDataSource.fromKey("grove")

class NotSaved extends Error {}

/** Asks Notion for one key, not our copy of it. Used before planting and after a failed write. */
function find(key: string, keep: (page: NotionPage) => void): Promise<Tree | null> {
  return new Promise((resolve, reject) => {
    let stop = () => {}
    const end = (f: () => void) => {
      clearTimeout(timer)
      setTimeout(() => stop())
      f()
    }
    const timer = setTimeout(() => end(() => reject(new NotSaved(explain("request_timeout")))), 12000)
    stop = source.createQuery({ filter: { key: "key", rich_text: { equals: key } } }).subscribe({
      limit: 5,
      onSnapshot: (s) => {
        if (s.isLoading) return
        if (s.error) return end(() => reject(new NotSaved(explain(s.error!.code))))
        for (const i of s.items) keep(i.page)
        end(() => resolve(unique(s.items.map((i) => treeFromPage(i.data)).filter((t) => t !== null))[0] ?? null))
      },
    })
  })
}

export function useTrees() {
  const live = useQuerySubscription(source.createQuery({ sorts: [{ key: "planted", direction: "descending" }] }), { limit: LIMIT })
  const [mine, setMine] = useState<Record<string, { tree: Tree; at: number }>>({})
  const pages = useRef(new Map<string, NotionPage>())

  const snapshot = live.status === "success" ? live.value : null
  const rows = useMemo(() => {
    for (const i of snapshot?.items ?? []) pages.current.set(i.page.getKey(), i.page)
    return unique((snapshot?.items ?? []).map((i) => treeFromPage(i.data)).filter((t) => t !== null))
  }, [snapshot])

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
    find: (key) => find(key, (page) => pages.current.set(page.getKey(), page)),
    create: async (tree) => {
      const r = await createPage({ parent: { type: "data_source_key", dataSourceKey: "grove" }, properties: treeProperties(tree) })
      if (r.status === "error") throw new NotSaved(explain(r.error.code))
      pages.current.set(r.page.getKey(), r.page)
      return { ...tree, page: r.page.getKey() }
    },
    update: async (page, tree) => {
      const ref = pages.current.get(page)
      if (!ref) throw new NotSaved("This tree is no longer in the grove.")
      const r = await ref.updateByKey({ properties: treeProperties(tree) })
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
    const page = tree.page ? pages.current.get(tree.page) : undefined
    if (next === tree || !page) return { ok: true }
    setMine((cur) => ({ ...cur, [tree.key]: { tree: next, at: Date.now() } }))
    const r = await page.updateByKey({ properties: waterProperties(next) })
    if (r.status === "success") return { ok: true }
    setMine((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== tree.key)))
    return { ok: false, message: explain(r.error.code) }
  }, [])

  return { trees, plant, water: give, loading: live.status === "loading", failure: live.status === "error" ? explain(live.error.code) : null, truncated: Boolean(snapshot?.hasMore) }
}
