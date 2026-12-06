import { duration, workdaysBetween } from "./calendar.ts"
import { count, long, phaseName, short, span } from "./format.ts"
import { Gantt } from "./Gantt.tsx"
import { type Analysis, slip, type Task } from "./schedule.ts"

const roomText = (n: number) => (n > 0 ? `${count(n, "day")} of room` : "Critical")

function Neighbour({ task, gap, onOpen }: { task: Task; gap: string; onOpen(id: string): void }) {
  return (
    <button className="near" onClick={() => onOpen(task.id)}>
      <b>{task.title}</b>
      <span>{span(task.start, task.end)}</span>
      <span className="soft">{gap}</span>
    </button>
  )
}

export function TaskDetail({ task, analysis, blocked, onTask, onOpenRow, onSlip }: {
  task: Task; analysis: Analysis; blocked: boolean; onTask(id: string): void; onOpenRow(id: string): void; onSlip(days: number): void
}) {
  const before = task.dependsOn.flatMap((id) => analysis.byId.get(id) ?? [])
  const after = (analysis.successors.get(task.id) ?? []).map((id) => analysis.byId.get(id)!)
  const slack = analysis.slack.get(task.id) ?? 0
  const canSlip = task.status !== "Done" && !blocked
  const gap = (a: Task, b: Task) => {
    const free = workdaysBetween(a.end, b.start) - 1
    return free < 0 ? "Overlaps" : free === 0 ? "No gap" : `${count(free, "day")} gap`
  }
  const all = [...analysis.byId.values()]
  const steps = canSlip ? [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ n, end: slip(all, task.id, n).after.end })) : []
  const delivery = analysis.delivery?.title ?? "The end"

  return (
    <div className="detail">
      <div className="title">
        <div>
          <p className="over">{task.ref}, {phaseName(task.phase)}</p>
          <h2>{task.title}</h2>
        </div>
        <button className="btn" onClick={() => onOpenRow(task.id)}>Open row</button>
      </div>
      <dl className="facts">
        <div><dt>{task.milestone ? "Date" : "Dates"}</dt><dd>{task.milestone ? long(task.start) : span(task.start, task.end)}</dd></div>
        <div><dt>Length</dt><dd>{task.milestone ? "Milestone" : count(duration(task.start, task.end), "working day")}</dd></div>
        <div><dt>Owner</dt><dd>{task.owner || "Nobody yet"}</dd></div>
        <div><dt>Status</dt><dd>{task.status}</dd></div>
      </dl>
      {task.notes && <p className="notes">{task.notes}</p>}
      <div className="chain">
        <section>
          <h3>Waits for</h3>
          {before.map((t) => <Neighbour key={t.id} task={t} gap={gap(t, task)} onOpen={onTask} />)}
          {!before.length && <p className="soft">Nothing. It can start any time.</p>}
        </section>
        <section>
          <h3>Holds up</h3>
          {after.map((t) => <Neighbour key={t.id} task={t} gap={gap(task, t)} onOpen={onTask} />)}
          {!after.length && <p className="soft">Nothing. This is the end of the line.</p>}
        </section>
      </div>
      {canSlip && (
        <section>
          <h3>If it runs late</h3>
          <p className="lead">{slack > 0 ? `${count(slack, "working day")} of room, then ${delivery.toLowerCase()} moves.` : `No room. ${delivery} moves from the first day.`}</p>
          <div className="ladder">
            {steps.map((s) => (
              <button key={s.n} data-late={s.end > analysis.end || undefined} onClick={() => onSlip(s.n)} aria-label={`${count(s.n, "day")} late: ${delivery} ${long(s.end)}`}>
                <span>+{s.n}</span><b>{short(s.end)}</b>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

type GanttProps = Omit<Parameters<typeof Gantt>[0], "range" | "collapsed" | "rowHeight" | "showPhases">

export function PhaseDetail({ phase, tasks, analysis, gantt, onTask }: { phase: string; tasks: Task[]; analysis: Analysis; gantt: GanttProps; onTask(id: string): void }) {
  const inside = new Set(tasks.map((t) => t.id))
  const start = Math.min(...tasks.map((t) => t.start))
  const end = Math.max(...tasks.map((t) => t.end))
  const work = tasks.filter((t) => !t.milestone)
  const done = work.filter((t) => t.status === "Done").length
  const room = Math.min(...tasks.map((t) => analysis.slack.get(t.id) ?? 0))
  const unique = (list: Task[]) => [...new Map(list.filter((t) => !inside.has(t.id)).map((t) => [t.id, t])).values()]
  const incoming = unique(tasks.flatMap((t) => t.dependsOn.flatMap((id) => analysis.byId.get(id) ?? [])))
  const outgoing = unique(tasks.flatMap((t) => (analysis.successors.get(t.id) ?? []).map((id) => analysis.byId.get(id)!)))
  return (
    <div className="detail">
      <div className="title"><h2>{phaseName(phase)}</h2></div>
      <dl className="facts">
        <div><dt>Dates</dt><dd>{span(start, end)}</dd></div>
        <div><dt>Finished</dt><dd>{done} of {work.length} tasks</dd></div>
        <div><dt>Tightest task</dt><dd>{done === work.length ? "All done" : roomText(room)}</dd></div>
        <div><dt>People</dt><dd>{[...new Set(tasks.map((t) => t.owner.split(" ")[0]).filter(Boolean))].join(", ")}</dd></div>
      </dl>
      <div className="zoom"><Gantt {...gantt} tasks={tasks} range={{ from: start - 2, to: end + 9 }} rowHeight={34} collapsed={new Set()} showPhases={false} /></div>
      <div className="chain">
        <section>
          <h3>Needs from other phases</h3>
          {incoming.map((t) => <Neighbour key={t.id} task={t} gap={phaseName(t.phase)} onOpen={onTask} />)}
          {!incoming.length && <p className="soft">Nothing.</p>}
        </section>
        <section>
          <h3>Hands over to</h3>
          {outgoing.map((t) => <Neighbour key={t.id} task={t} gap={phaseName(t.phase)} onOpen={onTask} />)}
          {!outgoing.length && <p className="soft">Nothing.</p>}
        </section>
      </div>
    </div>
  )
}
