// Both blocks on in-memory sample rows, without Notion. `npm run preview` opens it in your browser.
// URL options: ?block=gates|slip  ?ref=3.4  ?theme=dark  ?today=2026-12-09  ?fail=3  ?done=3.1,3.4  ?state=loading|error|cycle
import { useState } from "react"
import { createRoot } from "react-dom/client"
import { GatesView } from "../blocks/gates/src/GatesView.tsx"
import { SlipModule } from "../blocks/slip/src/SlipModule.tsx"
import { buildProject } from "../seed/project.ts"
import { toDay } from "../shared/calendar.ts"
import type { Batch } from "../shared/changes.ts"
import type { SlipIO, StatusIO, TasksData } from "../shared/plan-data.ts"

const q = new URLSearchParams(location.search)
const block = q.get("block") ?? "gates"
if (block === "gates") await import("../blocks/gates/src/style.css")
else await import("../blocks/slip/src/style.css")
document.documentElement.dataset.look = q.get("theme") ?? "light"
const state = q.get("state")
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

const uuid = (ref: string) => `00000000-0000-4000-8000-${ref.replace(".", "").padStart(12, "0")}`
const finished = q.get("done")?.split(",") ?? []
let tasks = buildProject().map((t) => ({ ...t, id: uuid(t.ref), dependsOn: t.dependsOn.map(uuid), status: finished.includes(t.ref) ? ("Done" as const) : t.status }))
if (state === "cycle") tasks = tasks.map((t) => (t.ref === "3.5" ? { ...t, dependsOn: [...t.dependsOn, uuid("3.7")] } : t))
let batches: Batch[] = []
let failures = Number(q.get("fail") ?? 0)
let page = uuid(q.get("ref") ?? "3.4")
let notify = () => {}
const save = async (ms: number) => {
  await wait(ms)
  if (failures-- > 0) throw new Error("Save not confirmed")
}

const io: SlipIO & StatusIO = {
  readDates: async (id) => tasks.find((t) => t.id === id) ?? null,
  async writeDates(id, d) {
    await save(120)
    tasks = tasks.map((t) => (t.id === id ? { ...t, start: d.start, end: d.end } : t))
    notify()
  },
  async setStatus(id, _from, to) {
    await save(250)
    tasks = tasks.map((t) => (t.id === id ? { ...t, status: to } : t))
    notify()
  },
  async createBatch(b) {
    batches = [{ ...b, id: String(batches.length + 1), loggedAt: new Date().toISOString() }, ...batches]
    notify()
    return batches[0].id
  },
  async setBatchState(id, s) {
    batches = batches.map((b) => (b.id === id ? { ...b, state: s } : b))
    notify()
  },
  async openRow(id) {
    if (block === "slip") page = id
    notify()
  },
}

function Preview() {
  const [, tick] = useState(0)
  notify = () => tick((n) => n + 1)
  const data: TasksData =
    state === "loading" ? { status: "loading" }
    : state === "error" ? { status: "error", message: "You don't have access to the Tasks database." }
    : { status: "ready", tasks, undated: [], incomplete: false }
  return block === "gates"
    ? <GatesView data={data} io={io} today={toDay(q.get("today") ?? "2026-12-04")} />
    : <SlipModule pageId={page} tasks={data} log={{ status: "ready", batches }} io={io} />
}
createRoot(document.getElementById("root")!).render(<Preview />)
