// The dependency engine: finish-to-start links, working days, slack and slips.
import { addWorkdays, duration, onOrAfter, onOrBefore, workdaysBetween } from "./calendar.ts"

export type Status = "Not started" | "In progress" | "Done"

export type Task = {
  id: string
  ref: string
  title: string
  phase: string
  owner: string
  status: Status
  milestone: boolean
  dependsOn: string[]
  notes: string
  /** First and last day, inclusive, as day numbers. */
  start: number
  end: number
}

export type Dates = { start: number; end: number }
export type Change = { id: string; from: Dates; to: Dates }

export type Analysis = {
  byId: Map<string, Task>
  successors: Map<string, string[]>
  /** Predecessors first. Empty when the plan contains a loop. */
  order: string[]
  /** One loop, in dependency order, or null. */
  cycle: string[] | null
  /** Links to rows that are not in the plan. */
  missing: { id: string; dependsOn: string }[]
  /** Tasks whose dates already start before a prerequisite finishes. */
  conflicts: { id: string; dependsOn: string }[]
  /** Last day of the whole plan, and the task that sits there. */
  end: number
  delivery: Task | null
  /** Working days a task can slip before `end` moves. */
  slack: Map<string, number>
  critical: Set<string>
}

export type Slip = {
  id: string
  days: number
  changes: Change[]
  /** Downstream tasks whose own gap soaked up the slip. */
  absorbed: string[]
  /** Downstream tasks that would have to move but have already started. */
  held: string[]
  tasks: Task[]
  before: Analysis
  after: Analysis
}

/** The first day a task may start when its prerequisite ends on `end`. */
const dayAfter = (end: number): number => onOrAfter(end + 1)

export function analyse(tasks: Task[]): Analysis {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const successors = new Map<string, string[]>(tasks.map((t) => [t.id, []]))
  const missing: Analysis["missing"] = []
  const conflicts: Analysis["conflicts"] = []
  const waiting = new Map<string, number>()

  for (const t of tasks) {
    let count = 0
    for (const p of new Set(t.dependsOn)) {
      const pred = byId.get(p)
      if (!pred) {
        missing.push({ id: t.id, dependsOn: p })
        continue
      }
      successors.get(p)!.push(t.id)
      count++
      if (p !== t.id && t.start <= pred.end) conflicts.push({ id: t.id, dependsOn: p })
    }
    waiting.set(t.id, count)
  }

  const order = tasks.filter((t) => waiting.get(t.id) === 0).map((t) => t.id)
  for (let i = 0; i < order.length; i++)
    for (const s of successors.get(order[i])!) {
      const left = waiting.get(s)! - 1
      waiting.set(s, left)
      if (left === 0) order.push(s)
    }

  const end = tasks.length ? Math.max(...tasks.map((t) => t.end)) : 0
  const last = tasks.filter((t) => t.end === end)
  const delivery = last.find((t) => t.milestone) ?? last[0] ?? null
  const slack = new Map<string, number>()
  const critical = new Set<string>()
  const base = { byId, successors, missing, conflicts, end, delivery, slack, critical }

  if (order.length < tasks.length) return { ...base, order: [], cycle: findCycle(tasks, new Set(order), byId) }

  // Backward pass: the latest each task can finish without moving `end`.
  const latestStart = new Map<string, number>()
  for (const id of [...order].reverse()) {
    const t = byId.get(id)!
    let finish = end
    for (const s of successors.get(id)!) finish = Math.min(finish, onOrBefore(latestStart.get(s)! - 1))
    latestStart.set(id, addWorkdays(onOrBefore(finish), 1 - duration(t.start, t.end)))
    const room = workdaysBetween(t.end, finish)
    slack.set(id, room)
    if (room <= 0 && t.status !== "Done") critical.add(id)
  }
  return { ...base, order, cycle: null }
}

/** Every unresolved task has an unresolved prerequisite, so walking back must revisit one. */
function findCycle(tasks: Task[], resolved: Set<string>, byId: Map<string, Task>): string[] {
  const path: string[] = []
  let id = tasks.find((t) => !resolved.has(t.id))!.id
  while (!path.includes(id)) {
    path.push(id)
    id = byId.get(id)!.dependsOn.find((p) => byId.has(p) && !resolved.has(p))!
  }
  return path.slice(path.indexOf(id)).reverse()
}

/**
 * What happens if one task runs `days` working days late.
 * A task under way keeps its start and finishes later. Everything downstream moves only as
 * far as it has to, so gaps in the plan absorb the slip. Nothing is ever pulled earlier.
 */
export function slip(tasks: Task[], id: string, days: number): Slip {
  const before = analyse(tasks)
  if (before.cycle) throw new Error("The plan has a dependency loop, so a slip can't be calculated.")
  const source = before.byId.get(id)
  if (!source) throw new Error("That task is no longer in the plan.")
  if (source.status === "Done") throw new Error("A finished task can't slip.")

  const next = new Map(before.byId)
  const moved = new Set<string>()
  const absorbed: string[] = []
  const held: string[] = []
  if (days > 0) {
    const start = source.status === "In progress" ? source.start : addWorkdays(source.start, days)
    next.set(id, { ...source, start, end: addWorkdays(source.end, days) })
    moved.add(id)
  }

  for (const tid of before.order) {
    const t = next.get(tid)!
    if (tid === id) continue
    const pushers = t.dependsOn.filter((p) => moved.has(p))
    if (!pushers.length) continue
    const earliest = Math.max(...pushers.map((p) => dayAfter(next.get(p)!.end)))
    if (earliest <= t.start) absorbed.push(tid)
    else if (t.status !== "Not started") held.push(tid)
    else {
      next.set(tid, { ...t, start: earliest, end: addWorkdays(earliest, duration(t.start, t.end) - 1) })
      moved.add(tid)
    }
  }

  const changes = before.order
    .filter((tid) => moved.has(tid))
    .map((tid): Change => {
      const a = before.byId.get(tid)!
      const b = next.get(tid)!
      return { id: tid, from: { start: a.start, end: a.end }, to: { start: b.start, end: b.end } }
    })
  const after = tasks.map((t) => next.get(t.id)!)
  return { id, days, changes, absorbed, held, tasks: after, before, after: analyse(after) }
}
