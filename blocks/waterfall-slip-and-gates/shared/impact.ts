// What a slip means for a reader: which milestones, phases and tasks move, and by how much.
import { workdaysBetween } from "./calendar.ts"
import { byRef } from "./format.ts"
import type { Change, Slip, Task } from "./schedule.ts"

export type Moved = { task: Task; from: Change["from"]; to: Change["to"]; days: number }
export type PhaseImpact = { phase: string; endBefore: number; endAfter: number; tasks: Moved[] }
export type Impact = {
  /** The slipped task itself. */
  self: Moved | null
  /** Everything else that moves. Milestones are not repeated under their phase. */
  milestones: Moved[]
  phases: PhaseImpact[]
  absorbed: Task[]
  held: Task[]
  /** Working days the last day of the plan moves. */
  delivery: number
}

export function impact(slip: Slip): Impact {
  const moved = slip.changes
    .map((c): Moved => ({ task: slip.before.byId.get(c.id)!, from: c.from, to: c.to, days: workdaysBetween(c.from.end, c.to.end) }))
    .sort((a, b) => byRef(a.task, b.task))
  const others = moved.filter((m) => m.task.id !== slip.id)
  const endOf = (tasks: Iterable<Task>, phase: string) => Math.max(...[...tasks].filter((t) => t.phase === phase).map((t) => t.end))
  const touched = [...new Set(moved.map((m) => m.task.phase))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
  return {
    self: moved.find((m) => m.task.id === slip.id) ?? null,
    milestones: others.filter((m) => m.task.milestone).sort((a, b) => a.from.end - b.from.end),
    phases: touched.map((phase) => ({
      phase,
      endBefore: endOf(slip.before.byId.values(), phase),
      endAfter: endOf(slip.tasks, phase),
      tasks: others.filter((m) => m.task.phase === phase && !m.task.milestone),
    })),
    absorbed: slip.absorbed.map((id) => slip.before.byId.get(id)!),
    held: slip.held.map((id) => slip.before.byId.get(id)!),
    delivery: workdaysBetween(slip.before.end, slip.after.end),
  }
}
