// Milestones read as gates: what has to be finished before each one, and what holds it now.
import { onOrAfter, workdaysBetween } from "./calendar.ts"
import { byRef } from "./format.ts"
import { analyse, slip, type Task } from "./schedule.ts"

/** Something that must be finished before a gate, however far upstream. */
export type Step = {
  task: Task
  state: "done" | "ready" | "waiting"
  /** Direct prerequisites that are still open. */
  waitsFor: Task[]
  /** Working days it can run late before this gate moves. */
  room: number
}

export type Gate = {
  task: Task
  passed: boolean
  /** In date order. Includes earlier milestones; the counts below don't. */
  steps: Step[]
  done: number
  open: number
  /** The open step that can be finished now and has the least room. Null when nothing is left but the gate. */
  holding: Step | null
  /** Working days before the last milestone moves; for the last gate, before the gate itself does. */
  buffer: number
  /** Where the gate lands if overdue work is finished today at the earliest. */
  expected: number
  late: number
}

export type Gates = { gates: Gate[]; cycle: string[] | null }

/**
 * The plan as it looks from today: unfinished work can't end in the past, and work that
 * hasn't begun can't start there. Uses the same slips as the rest of the plan.
 */
export function fromToday(tasks: Task[], today: number): Task[] {
  const now = onOrAfter(today)
  let plan = tasks
  for (const id of analyse(tasks).order) {
    const t = plan.find((x) => x.id === id)!
    if (t.status === "Done") continue
    const late = workdaysBetween(t.status === "In progress" ? t.end : t.start, now)
    if (late > 0) plan = slip(plan, id, late).tasks
  }
  return plan
}

export function upstream(byId: Map<string, Task>, id: string): Task[] {
  const seen = new Set<string>()
  const queue = [...byId.get(id)!.dependsOn]
  for (let next = queue.pop(); next; next = queue.pop()) {
    const t = byId.get(next)
    if (!t || seen.has(next)) continue
    seen.add(next)
    queue.push(...t.dependsOn)
  }
  return [...seen].map((x) => byId.get(x)!)
}

const inDateOrder = (a: Task, b: Task) => a.end - b.end || a.start - b.start || byRef(a, b)

export function readGates(tasks: Task[], today: number): Gates {
  const plan = analyse(tasks)
  if (plan.cycle) return { gates: [], cycle: plan.cycle }
  const expected = new Map(fromToday(tasks, today).map((t) => [t.id, t.end]))

  const gates = tasks.filter((t) => t.milestone).sort(inDateOrder).map((task): Gate => {
    const before = upstream(plan.byId, task.id).sort(inDateOrder)
    // Nothing upstream depends on anything outside this set, so the engine's slack is the room before this gate.
    const room = analyse([...before, task]).slack
    const steps = before.map((t): Step => {
      const waitsFor = t.dependsOn.flatMap((p) => plan.byId.get(p) ?? []).filter((p) => p.status !== "Done")
      return { task: t, state: t.status === "Done" ? "done" : waitsFor.length ? "waiting" : "ready", waitsFor, room: room.get(t.id)! }
    })
    const work = steps.filter((s) => !s.task.milestone)
    const done = work.filter((s) => s.state === "done").length
    const open = steps.filter((s) => s.state !== "done")
    const ready = open.filter((s) => s.state === "ready").sort((a, b) => a.room - b.room || inDateOrder(a.task, b.task))
    const isLast = task.id === plan.delivery?.id
    return {
      task, steps, done, open: work.length - done,
      passed: task.status === "Done",
      holding: ready[0] ?? null,
      buffer: isLast ? Math.min(...open.map((s) => s.room), Infinity) : plan.slack.get(task.id)!,
      expected: expected.get(task.id)!,
      late: Math.max(0, workdaysBetween(task.end, expected.get(task.id)!)),
    }
  })
  return { gates, cycle: null }
}
