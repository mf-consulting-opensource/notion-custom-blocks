// In-memory stand-in for the custom blocks SDK: rows from the same seed `npm run seed`
// writes, live queries, updates and creates. For screenshots and click-throughs outside
// Notion only; `vite build --mode preview` swaps it in, the deployed bundle never has it.
import { useEffect, useState, type ReactNode } from "react"
import { cutRow, mentionRow, postRow, signalRow } from "../../../seed/rows.ts"
import { seed } from "../../../seed/seed.ts"

type Any = any
type Row = { key: string; source: string; props: Record<string, Any>; created: string; edited: string; archived: boolean }
const rows = new Map<string, Row>()
const listeners = new Set<() => void>()
let seq = 0
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`
const texts = (a: Any[]) => a.map((t) => ({ ...t, plain_text: t.text?.content ?? "" }))
function typed(v: Any): Any {
  const type = v.type ?? Object.keys(v)[0]!
  const val = type === "title" || type === "rich_text" ? texts(v[type]) : type === "files" ? v.files.map((f: Any) => ({ name: f.name, type: "external", external: { url: `./${f.name}` } })) : v[type]
  return { type, [type]: val }
}
const put = (source: string, props: Record<string, Any>, hoursAgo = 0): string => {
  const key = uuid()
  const at = new Date(Date.now() - hoursAgo * 3600_000).toISOString()
  rows.set(key, { key, source, props: Object.fromEntries(Object.entries(props).map(([k, v]) => [k, typed(v)])), created: at, edited: at, archived: false })
  return key
}

const s = seed(new Date())
const ids: Record<string, string> = {}
if (!new URLSearchParams(location.search).has("empty")) {
  s.signals.forEach((x) => (ids[x.ref] = put("signals", signalRow(x, new Date()), x.daysAgo * 24)))
  s.cuts.forEach((x, i) => (ids[x.ref] = put("cuts", cutRow(x), 24 * (i + 1))))
  s.mentions.forEach((x) => put("mentions", mentionRow(x)))
  s.posts.forEach((x, i) => put("posts", postRow(x, i, new Date(), ids, {}), 20 + i))
}

const changed = () => listeners.forEach((l) => l())
const data = (r: Row) => ({ pageKey: r.key, createdTime: r.created, lastEditedTime: r.edited, getPropertyByKey: (k: string) => r.props[k] ?? null })
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const ref = (key: string) => ({
  getKey: () => key,
  get: async () => ({ status: "success", page: data(rows.get(key)!) }),
  updateByKey: async ({ properties }: Any) => {
    await wait(180)
    const r = rows.get(key)!
    rows.set(key, { ...r, props: { ...r.props, ...Object.fromEntries(Object.entries(properties).map(([k, v]) => [k, typed(v)])) }, edited: new Date().toISOString() })
    changed()
    return { status: "success", page: data(rows.get(key)!) }
  },
  archive: async () => (rows.set(key, { ...rows.get(key)!, archived: true }), changed(), { status: "success", page: data(rows.get(key)!) }),
  unarchive: async () => (rows.set(key, { ...rows.get(key)!, archived: false }), changed(), { status: "success", page: data(rows.get(key)!) }),
})
const refs = new Map<string, Any>()
const refOf = (key: string) => refs.get(key) ?? (refs.set(key, ref(key)), refs.get(key))

function passes(r: Row, f: Any): boolean {
  if (!f) return true
  if (f.and) return f.and.every((x: Any) => passes(r, x))
  const [type, cond] = Object.entries(f).find(([k]) => k !== "key") as [string, Any]
  const name = r.props[f.key]?.[type]?.name ?? null
  return cond.equals !== undefined ? name === cond.equals : name !== null
}

export const NotionDataSource = { fromKey: (source: string) => ({ createQuery: (q: Any) => ({ source, ...q }) }) }
export function useQuerySubscription(q: Any, _o?: Any) {
  const [, set] = useState(0)
  useEffect(() => {
    const l = () => set((n) => n + 1)
    listeners.add(l)
    return () => void listeners.delete(l)
  }, [])
  const items = [...rows.values()].filter((r) => r.source === q.source && !r.archived && passes(r, q.filter)).map((r) => ({ page: refOf(r.key), data: data(r) }))
  return { status: "success", value: { items, isLoading: false, hasMore: false } }
}
export const useTheme = () => (new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light")
export const NotionCustomBlock = ({ children }: { children: ReactNode }) => children
export async function createPage({ parent, properties }: Any) {
  await wait(250)
  const key = put(parent.dataSourceKey, properties)
  changed()
  return { status: "success", page: refOf(key), data: data(rows.get(key)!) }
}
export const openPage = async (key: string) => ((window as Any).opened = key, { status: "success", pageKey: key })
export const openExternalUrl = async () => ({ status: "success" })
;(window as Any).rows = () => [...rows.values()]
