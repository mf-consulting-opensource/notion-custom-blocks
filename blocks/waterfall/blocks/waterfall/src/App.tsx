import { useEffect, useMemo, useState } from "react"
import { workdaysBetween } from "./calendar.ts"
import { type Batch, type BatchState, inverse, reconcile, same, type WriteReport, writeChanges } from "./changes.ts"
import { PhaseDetail, TaskDetail } from "./Details.tsx"
import { count, long, phasesOf, short, span } from "./format.ts"
import { Gantt } from "./Gantt.tsx"
import type { PlanData, PlanIO } from "./plan-data.ts"
import { analyse, type Change, type Dates, slip as calcSlip, type Slip, type Task } from "./schedule.ts"

/** The heading above the plan. Change it to your project's name. */
const PROJECT = "Fernhill Roastery"

type View = { at: "plan" } | { at: "task"; id: string } | { at: "phase"; phase: string }
type Run = { verb: "Saving" | "Restoring"; done: number; total: number; tasks: Task[]; batchId: string | null }
type Notice = { tone: "good" | "bad"; text: string }

export function App({ data, io }: { data: PlanData; io: PlanIO }) {
  if (data.status === "loading") return <Shell><p className="state" role="status">Loading the plan…</p></Shell>
  if (data.status === "error") return <Shell><p className="state" role="alert"><b>The plan didn't load.</b> {data.message}</p></Shell>
  if (!data.tasks.length) return <Shell><p className="state"><b>No dated tasks yet.</b> Add a row with dates to the tasks database and it appears here.</p></Shell>
  return <Plan data={data} io={io} />
}

const Shell = ({ children }: { children: React.ReactNode }) => (
  <main className="app"><header className="top"><h1>{PROJECT}</h1></header>{children}</main>
)

function Plan({ data, io }: { data: Extract<PlanData, { status: "ready" }>; io: PlanIO }) {
  const [view, setView] = useState<View>({ at: "plan" })
  const [selected, setSelected] = useState<string | null>(null)
  const [days, setDays] = useState(0)
  const [run, setRun] = useState<Run | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  // Saved dates the live query hasn't delivered yet.
  const [saved, setSaved] = useState<Map<string, Dates>>(new Map())

  useEffect(() => {
    if (!saved.size) return
    const live = new Map(data.tasks.map((t) => [t.id, t]))
    if ([...saved].every(([id, d]) => !live.has(id) || same(live.get(id)!, d))) return setSaved(new Map())
    const timer = setTimeout(() => setSaved(new Map()), 8000)
    return () => clearTimeout(timer)
  }, [data.tasks, saved])

  const tasks = useMemo(() => (saved.size ? data.tasks.map((t) => ({ ...t, ...saved.get(t.id) })) : data.tasks), [data.tasks, saved])
  const plan = useMemo(() => analyse(tasks), [tasks])
  const task = selected ? plan.byId.get(selected) : undefined
  const blocked = !!plan.cycle || data.incomplete
  const slip = useMemo<Slip | null>(
    () => (task && days > 0 && !blocked && !run && task.status !== "Done" ? calcSlip(tasks, task.id, days) : null),
    [tasks, task, days, blocked, run],
  )
  const shownTasks = run?.tasks ?? slip?.tasks ?? tasks
  const shown = useMemo(() => analyse(shownTasks), [shownTasks])

  const lastBatch = data.batches.find((b) => b.state !== "Undone")
  const settled = lastBatch?.state === "Applied"
  // Someone else's save may still be running, so a fresh "Applying" isn't a problem yet.
  const stuck = !run && lastBatch && !settled && (lastBatch.state.startsWith("Partly") || Date.now() - Date.parse(lastBatch.loggedAt) > 30_000) ? lastBatch : null

  // Leave room on the right so a slip doesn't rescale the chart.
  const range = useMemo(() => ({ from: Math.min(...tasks.map((t) => t.start)) - 2, to: plan.end + 30 }), [tasks, plan.end])
  const fits = shown.end + 20 > range.to ? { ...range, to: shown.end + 30 } : range
  const collapsed = new Set(phasesOf(tasks).filter((g) => folded[g.phase] ?? g.tasks.every((t) => t.status === "Done")).map((g) => g.phase))

  function select(id: string) {
    if (run) return
    if (id !== selected) setDays(0)
    setSelected(id)
    setNotice(null)
  }
  function trySlip(id: string, n: number) {
    if (run) return
    setSelected(id)
    setDays(n)
    setNotice(null)
  }
  function clear() {
    setSelected(null)
    setDays(0)
  }

  async function write(verb: Run["verb"], changes: Change[], batch: () => Promise<string>, states: { ok: BatchState; partial: BatchState }, doneText: string) {
    const target = new Map(changes.map((c) => [c.id, c.to]))
    const goal = tasks.map((t) => ({ ...t, ...target.get(t.id) }))
    setNotice(null)
    setRun({ verb, done: 0, total: changes.length, tasks: goal, batchId: null })
    let batchId: string
    try {
      batchId = await batch()
    } catch (e) {
      setRun(null)
      setNotice({ tone: "bad", text: `Nothing was changed. The change log couldn't be written: ${message(e)}` })
      return
    }
    const report = await writeChanges(changes, io, (done) => setRun((r) => r && { ...r, done }))
    setSaved(new Map(report.saved.map((id) => [id, target.get(id)!])))
    let logProblem = ""
    await io.setBatchState(batchId, report.failed.length ? states.partial : states.ok).catch((e) => (logProblem = ` The change log wasn't updated: ${message(e)}`))
    setRun(null)
    clear()
    setNotice({ tone: report.failed.length || report.drifted.length || logProblem ? "bad" : "good", text: describe(verb, report, changes.length, doneText, plan.byId) + logProblem })
  }

  const apply = () => {
    if (!slip || !task) return
    const title = `${task.title}: +${count(days, "working day")}`
    void write(
      "Saving", slip.changes,
      () => io.createBatch({ title, state: "Applying", deliveryBefore: slip.before.end, deliveryAfter: slip.after.end, changes: slip.changes }),
      { ok: "Applied", partial: "Partly applied" },
      slip.after.end === slip.before.end ? `${shown.delivery?.title} stays on ${long(slip.after.end)}.` : `${shown.delivery?.title} is now ${long(slip.after.end)}.`,
    )
  }
  const finish = (b: Batch) =>
    void write("Saving", b.changes, async () => (await io.setBatchState(b.id, "Applying"), b.id), { ok: "Applied", partial: "Partly applied" }, "The change is complete.")
  const undo = (b: Batch) =>
    void write("Restoring", inverse(b.changes), async () => (await io.setBatchState(b.id, "Undoing"), b.id), { ok: "Undone", partial: "Partly undone" }, `${plan.delivery?.title} is back to ${long(b.deliveryBefore)}.`)

  const open = (id: string) => io.openRow(id).catch((e) => setNotice({ tone: "bad", text: `The row didn't open: ${message(e)}` }))
  const name = (id: string) => plan.byId.get(id)?.title ?? "a missing row"
  const shift = workdaysBetween(plan.end, shown.end)
  const gantt = {
    tasks: shownTasks, analysis: shown, slip, selected, locked: blocked || !!run,
    onSelect: select, onSlip: trySlip, onOpen: (id: string) => !run && setView({ at: "task", id }),
  }
  const detail = view.at === "task" ? plan.byId.get(view.id) : undefined
  const phase = view.at === "phase" ? phasesOf(shownTasks).find((g) => g.phase === view.phase) : undefined

  return (
    <main className="app">
      <header className="top">
        <div>
          {detail || phase ? (
            <button className="back" onClick={() => setView({ at: "plan" })}><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M7 1.5 3 5l4 3.5" /></svg>Whole plan</button>
          ) : (
            <p className="over">{count(tasks.filter((t) => !t.milestone).length, "task")}, {count(tasks.filter((t) => t.milestone).length, "milestone")}</p>
          )}
          <h1>{PROJECT}</h1>
        </div>
        <div className="delivery" data-late={shift > 0 || undefined} aria-live="polite">
          <p className="over">{shown.delivery?.title}</p>
          <p className="date">
            {shift > 0 && <s>{long(plan.end)}</s>}
            <strong key={shown.end}>{long(shown.end)}</strong>
          </p>
        </div>
      </header>

      {plan.cycle && <p className="issue" role="alert"><b>These tasks wait for each other:</b> {[...plan.cycle, plan.cycle[0]].map(name).join(" → ")}. Remove one link to calculate dates again.</p>}
      {data.incomplete && <p className="issue" role="alert"><b>Only part of the plan is loaded.</b> Slips are off because tasks could be missing.</p>}
      {!!plan.conflicts.length && !plan.cycle && !run && <p className="issue"><b>{name(plan.conflicts[0].id)}</b> starts before <b>{name(plan.conflicts[0].dependsOn)}</b> is finished{plan.conflicts.length > 1 ? `, and ${count(plan.conflicts.length - 1, "other overlap")}` : ""}.</p>}
      {!!plan.missing.length && <p className="issue"><b>{name(plan.missing[0].id)}</b> depends on a row that isn't in this plan.</p>}
      {!!data.undated.length && <p className="issue">Without dates, so not shown: {data.undated.join(", ")}.</p>}

      {detail ? (
        <TaskDetail task={detail} analysis={plan} blocked={blocked} onTask={(id) => setView({ at: "task", id })} onOpenRow={open}
          onSlip={(n) => { trySlip(detail.id, n); setView({ at: "plan" }) }} />
      ) : (
        <>
          <section className="desk" aria-live="polite">
            {run ? (
              <div className="say">
                <h2>{run.verb} {run.done} of {run.total} rows</h2>
                <div className="meter"><i style={{ width: `${(run.done / run.total) * 100}%` }} /></div>
              </div>
            ) : stuck ? (
              <Stuck batch={stuck} tasks={plan.byId} detail={notice?.text} onFinish={() => (stuck.state.endsWith("undone") || stuck.state === "Undoing" ? undo(stuck) : finish(stuck))} onBack={() => (stuck.state.endsWith("undone") || stuck.state === "Undoing" ? finish(stuck) : undo(stuck))} />
            ) : task ? (
              <TaskDesk task={task} slip={slip} days={days} slack={plan.slack.get(task.id) ?? 0} blocked={blocked} deliveryTitle={plan.delivery?.title ?? "The end"}
                onDays={setDays} onApply={apply} onClear={clear} onDetails={() => setView({ at: "task", id: task.id })} nameOf={name} />
            ) : (
              <>
                <div className="say">
                  <h2 data-tone={notice?.tone}>{notice ? notice.text : blocked ? "Delays can't be calculated right now" : "What if something runs late?"}</h2>
                  <p>{notice ? (settled && notice.tone === "good" ? `Last change: ${lastBatch.title}` : "") : blocked ? "The note above says why." : "Pick a task or drag its bar to the right."}</p>
                </div>
                <div className="acts">
                  {settled && lastBatch && <button className="btn" onClick={() => undo(lastBatch)} title={lastBatch.title}>Undo last change</button>}
                </div>
              </>
            )}
          </section>
          {phase ? (
            <PhaseDetail phase={phase.phase} tasks={phase.tasks} analysis={shown} gantt={gantt} onTask={gantt.onOpen} />
          ) : (
            <div className="scroll">
              <Gantt {...gantt} range={fits} rowHeight={24} collapsed={collapsed} showPhases
                onToggle={(ph) => setFolded((f) => ({ ...f, [ph]: !collapsed.has(ph) }))} onPhase={(ph) => setView({ at: "phase", phase: ph })} />
            </div>
          )}
          {!plan.cycle && <footer className="key">
            <span><i className="k-critical" />Critical: a delay here moves {plan.delivery?.title.toLowerCase()}</span>
            <span><i className="k-slack" />Has room</span>
            <span><i className="k-done" />Done</span>
            <span><i className="k-off" />No work</span>
          </footer>}
        </>
      )}
    </main>
  )
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

function describe(verb: Run["verb"], r: WriteReport, total: number, doneText: string, byId: Map<string, Task>): string {
  const names = (ids: string[]) => ids.slice(0, 2).map((id) => byId.get(id)?.title ?? "a missing row").join(", ") + (ids.length > 2 ? ` and ${ids.length - 2} more` : "")
  if (r.failed.length) return `${r.saved.length} of ${total} rows saved. Not saved: ${names(r.failed.map((f) => f.id))}.`
  if (r.drifted.length) return `${r.saved.length} of ${total} rows saved. Left alone because the dates were edited since: ${names(r.drifted)}.`
  return `${count(r.saved.length, "row")} ${verb === "Restoring" ? "restored" : "saved"}. ${doneText}`
}

function TaskDesk(p: { task: Task; slip: Slip | null; days: number; slack: number; blocked: boolean; deliveryTitle: string; nameOf(id: string): string; onDays(n: number): void; onApply(): void; onClear(): void; onDetails(): void }) {
  const { task, slip } = p
  const done = task.status === "Done"
  const shift = slip ? workdaysBetween(slip.before.end, slip.after.end) : 0
  const pushed = slip ? slip.changes.length - 1 : 0
  const milestones = slip?.changes.filter((c) => c.id !== task.id && slip.before.byId.get(c.id)!.milestone).length ?? 0
  const facts = slip && [
    shift ? `${p.deliveryTitle} moves ${count(shift, "working day")}` : `${p.deliveryTitle} holds`,
    milestones && count(milestones, "milestone moves", "milestones move"),
    slip.absorbed.length && `${slip.absorbed.length === 1 ? `${p.nameOf(slip.absorbed[0])} has` : `${slip.absorbed.length} tasks have`} enough room to stay put`,
    slip.held.length && `${count(slip.held.length, "task")} already started, left alone`,
  ].filter(Boolean)
  return (
    <>
      <div className="say">
        <h2>{slip ? `${task.title} +${count(p.days, "day")} pushes ${pushed ? count(pushed, "other row") : "nothing else"}` : task.title}</h2>
        <p>{facts ? facts.join(". ") + "." : done ? `Finished ${short(task.end)}. Finished work can't slip.` : `${task.owner}, ${span(task.start, task.end)}. ${room(p.slack, p.deliveryTitle)}`}</p>
      </div>
      <div className="acts">
        {!done && !p.blocked && (
          <div className="seg" role="group" aria-label="Working days late">
            {[1, 3, 5].map((n) => <button key={n} aria-pressed={p.days === n} onClick={() => p.onDays(p.days === n ? 0 : n)}>+{n}{n === 1 ? " day" : " days"}</button>)}
          </div>
        )}
        {slip ? (
          <>
            <button className="btn" onClick={p.onClear}>Discard</button>
            <button className="btn main" onClick={p.onApply}>Apply to {count(slip.changes.length, "row")}</button>
          </>
        ) : <button className="btn" onClick={p.onDetails}>Details</button>}
      </div>
    </>
  )
}

export const room = (slack: number, delivery: string) =>
  slack > 0 ? `Can slip ${count(slack, "working day")} before ${delivery.toLowerCase()} moves.` : `Critical: every day late moves ${delivery.toLowerCase()}.`

function Stuck(p: { batch: Batch; tasks: Map<string, Task>; detail?: string; onFinish(): void; onBack(): void }) {
  const n = reconcile(p.batch, (id) => p.tasks.get(id) ?? null)
  const undoing = p.batch.state === "Undoing" || p.batch.state === "Partly undone"
  return (
    <>
      <div className="say">
        <h2 data-tone="bad">{undoing ? "The undo" : "The change"} is only partly saved</h2>
        <p>{count(n.new, "row has", "rows have")} the new dates, {count(n.old, "row has", "rows have")} the old ones{n.other ? `, ${n.other} edited since` : ""}. {p.batch.title}.</p>
      </div>
      <div className="acts">
        <button className="btn" onClick={p.onBack}>{undoing ? "Use new dates" : "Put old dates back"}</button>
        <button className="btn main" onClick={p.onFinish}>{undoing ? "Finish undo" : "Finish saving"}</button>
      </div>
    </>
  )
}

