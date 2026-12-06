// The block on in-memory sample rows, without Notion. `npm run preview` opens it in your browser.
// URL options: ?theme=dark  ?fail=3 (the first three writes fail once)  ?state=loading|error|empty|cycle
import { useState } from "react"
import { createRoot } from "react-dom/client"
import { buildProject } from "../../../seed/project.ts"
import { App } from "../src/App.tsx"
import type { Batch } from "../src/changes.ts"
import type { PlanData, PlanIO } from "../src/plan-data.ts"
import "../src/style.css"

const q = new URLSearchParams(location.search)
document.documentElement.dataset.look = q.get("theme") ?? "light"
const state = q.get("state")
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

const uuid = (ref: string) => `00000000-0000-4000-8000-${ref.replace(".", "").padStart(12, "0")}`
let tasks = buildProject().map((t) => ({ ...t, id: uuid(t.ref), dependsOn: t.dependsOn.map(uuid) }))
if (state === "cycle") tasks = tasks.map((t) => (t.ref === "3.5" ? { ...t, dependsOn: [...t.dependsOn, uuid("3.7")] } : t))
let batches: Batch[] = []
let failures = Number(q.get("fail") ?? 0)
let notify = () => {}

const io: PlanIO = {
  readDates: async (id) => tasks.find((t) => t.id === id) ?? null,
  async writeDates(id, d) {
    await wait(220)
    if (failures-- > 0) throw new Error("Save not confirmed")
    tasks = tasks.map((t) => (t.id === id ? { ...t, start: d.start, end: d.end } : t))
    notify()
  },
  async createBatch(b) {
    await wait(120)
    batches = [{ ...b, id: String(batches.length + 1), loggedAt: new Date().toISOString() }, ...batches]
    notify()
    return batches[0].id
  },
  async setBatchState(id, s) {
    batches = batches.map((b) => (b.id === id ? { ...b, state: s } : b))
    notify()
  },
  openRow: async () => {},
}

function Preview() {
  const [, tick] = useState(0)
  notify = () => tick((n) => n + 1)
  const data: PlanData =
    state === "loading" ? { status: "loading" }
    : state === "error" ? { status: "error", message: "You don't have access to the Tasks database." }
    : { status: "ready", tasks: state === "empty" ? [] : tasks, undated: [], batches, incomplete: false }
  return <App data={data} io={io} />
}
createRoot(document.getElementById("root")!).render(<Preview />)
