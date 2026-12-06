// Local preview: the real interface on the sample rows, in memory. Not part of the deployed block.
import { useSyncExternalStore } from "react"
import ReactDOM from "react-dom/client"
import { seedRows } from "../../../seed/seed.ts"
import type { Plain, SourceKey } from "../../../src/shared/schema.ts"
import { App } from "./App.tsx"
import type { Row } from "./draft.ts"
import "./index.css"
import { StoreProvider, type Rows, type Store } from "./store.ts"

const query = new URLSearchParams(location.search)
const rows: Record<SourceKey, Row[]> = { documents: [], lines: [], clauses: [] }
for (const s of seedRows()) {
  rows.documents.push({ ...s.doc, net: null, tax: null, total: null, pdfStatus: "Not exported", pdfRequest: "", pdfVersion: "", pdfNote: "" } as Row)
  rows.lines.push(...s.lines.map((l) => ({ ...l, amount: null, document: s.doc.id }) as Row))
  rows.clauses.push(...s.clauses.map((c) => ({ ...c, document: s.doc.id }) as Row))
}
let version = 0
const listeners = new Set<() => void>()
const changed = () => { version++; listeners.forEach((l) => l()) }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const useVersion = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => version)
const ready = (list: Row[]): Rows => ({ status: "ready", rows: list, more: false })
const patch = (source: SourceKey, id: string, values: Record<string, Plain>) => {
  rows[source] = rows[source].map((r) => (r.id === id ? { ...r, ...values } : r))
  changed()
}
const store: Store = {
  useDocuments() { useVersion(); return query.has("loading") ? { status: "loading" } : query.has("empty") ? ready([]) : ready(rows.documents) },
  useParts(source, id) { useVersion(); return ready(rows[source].filter((r) => r.document === id)) },
  async update(source, id, values) {
    await sleep(250)
    if (query.has("fail")) return { ok: false, message: "You can't edit this page." }
    patch(source, id, values)
    if (values.pdfStatus === "Requested" && !query.has("stuck")) void sleep(900).then(() => patch(source, id, { pdfStatus: "Ready", pdfVersion: values.pdfRequest! }))
    return { ok: true, value: undefined }
  },
  async create(source, values) {
    const id = `${source}-${Math.random()}`
    rows[source] = [...rows[source], { pdfVersion: "", pdfNote: "", pdfRequest: "", ...values, id } as Row]
    changed()
    return { ok: true, value: id }
  },
  async remove(source, id) { rows[source] = rows[source].filter((r) => r.id !== id); changed(); return { ok: true, value: undefined } },
  openRow: async () => ({ ok: true, value: undefined }),
  openPdf: async () => ({ ok: true, value: undefined }),
}
Object.assign(window, { harnessRows: () => rows })
ReactDOM.createRoot(document.getElementById("root")!).render(<StoreProvider value={store}><App /></StoreProvider>)
