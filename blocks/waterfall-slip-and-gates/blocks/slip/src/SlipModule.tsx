import { useMemo, useState } from "react"
import { type Batch, reconcile } from "../../../shared/changes.ts"
import { count, long, phaseName, short, span } from "../../../shared/format.ts"
import { impact, type Impact, type Moved } from "../../../shared/impact.ts"
import { type BatchesData, message, type SlipIO, type TasksData } from "../../../shared/plan-data.ts"
import { analyse, slip as calcSlip, type Task } from "../../../shared/schedule.ts"
import { useSaver } from "./useSaver.ts"

const MAX_DAYS = 30
const key = (id: string) => id.replaceAll("-", "")
const State = ({ alert, children }: { alert?: boolean; children: React.ReactNode }) => (
  <main className="app"><p className="state" role={alert ? "alert" : "status"}>{children}</p></main>
)

export function SlipModule({ pageId, tasks, log, io }: { pageId: string | null; tasks: TasksData; log: BatchesData; io: SlipIO }) {
  if (tasks.status === "error") return <State alert><b>The plan didn't load.</b> {tasks.message}</State>
  if (log.status === "error") return <State alert><b>The change log didn't load.</b> {log.message}</State>
  if (tasks.status === "loading" || log.status === "loading") return <State>Loading the plan…</State>
  if (!pageId) return <State>Open a task from the plan to see what depends on it.</State>
  const task = tasks.tasks.find((t) => key(t.id) === key(pageId))
  if (!task)
    return tasks.undated.some((t) => key(t.id) === key(pageId))
      ? <State><b>This task has no dates yet.</b> Set Dates above and its place in the plan appears here.</State>
      : <State>This page isn't a task in the plan.</State>
  // A new key per row: one layout instance serves every page, and nothing may carry over.
  return <Module key={task.id} id={task.id} live={tasks.tasks} incomplete={tasks.incomplete} batches={log.batches} io={io} />
}

function Module({ id, live, incomplete, batches, io }: { id: string; live: Task[]; incomplete: boolean; batches: Batch[]; io: SlipIO }) {
  const [days, setDays] = useState(0)
  const [openError, setOpenError] = useState("")
  const saver = useSaver(live, batches, io)
  const { tasks, run, notice, stuck, undoable } = saver
  const plan = useMemo(() => analyse(tasks), [tasks])
  const task = plan.byId.get(id)!
  const slack = plan.slack.get(id) ?? 0
  const done = task.status === "Done"
  const canSlip = !done && !plan.cycle && !incomplete
  const slip = useMemo(() => (canSlip && days > 0 && !run ? calcSlip(tasks, id, days) : null), [canSlip, tasks, id, days, run])
  const effect = useMemo(() => slip && impact(slip), [slip])

  const delivery = plan.delivery?.title ?? "The last day"
  const isDelivery = plan.delivery?.id === id
  const end = slip?.after.end ?? plan.end
  const open = (row: string) => {
    setOpenError("")
    io.openRow(row).catch((e) => setOpenError(`The row didn't open: ${message(e)}`))
  }
  const step = (n: number) => {
    setDays(Math.max(0, Math.min(MAX_DAYS, n)))
    saver.clearNotice()
  }
  const apply = () => {
    if (!slip) return
    setDays(0)
    void saver.apply(slip, task.title, delivery)
  }

  const before = task.dependsOn.flatMap((p) => plan.byId.get(p) ?? [])
  const after = (plan.successors.get(id) ?? []).map((s) => plan.byId.get(s)!)
  const moves = new Map(slip?.changes.map((c) => [c.id, c.to.start]))
  const verdict = plan.cycle ? "Can't tell yet"
    : done ? "Finished"
    : slack <= 0 ? "No room"
    : `${count(slack, "day")} of room`
  const why = plan.cycle ? `These tasks wait for each other: ${[...plan.cycle, plan.cycle[0]].map((x) => plan.byId.get(x)!.title).join(" → ")}.`
    : incomplete ? "Only part of the plan is loaded, so a delay can't be calculated."
    : done ? "Finished work can't slip."
    : isDelivery ? "This is the date everything else leads to."
    : slack <= 0 ? `Every day late moves ${delivery.toLowerCase()}.`
    : `It can run ${count(slack, "working day")} late before ${delivery.toLowerCase()} moves.`

  return (
    <main className="app">
      <header className="top">
        <div>
          <h2 data-critical={(!done && slack <= 0) || undefined}>{verdict}</h2>
          <p className="soft">{why}</p>
        </div>
        <div className="delivery" data-late={end > plan.end || undefined} aria-live="polite">
          <p className="soft">{delivery}{end > plan.end && <>, was <s>{short(plan.end)}</s></>}</p>
          <p className="date"><strong key={end}>{long(end)}</strong></p>
        </div>
      </header>

      {run ? (
        <section className="desk" aria-live="polite">
          <p className="say">{run.verb} {run.done} of {count(run.total, "row")}</p>
          <div className="meter"><i style={{ width: `${(run.done / run.total) * 100}%` }} /></div>
        </section>
      ) : stuck ? (
        <Stuck batch={stuck} tasks={plan.byId} onFinish={() => void saver.finish(stuck)} onUndo={() => void saver.undo(stuck, delivery)} />
      ) : canSlip && (
        <section className="desk">
          <Stepper days={days} slack={slack} delivery={delivery} onDays={step} />
          {saver.busyElsewhere && <p className="soft">Another change to the plan is being saved.</p>}
          {slip && effect && (
            <>
              <Moves effect={effect} delivery={delivery} onOpen={open} />
              <div className="acts">
                <button className="btn" onClick={() => step(0)}>Discard</button>
                <button className="btn main" disabled={saver.busyElsewhere} onClick={apply}>Apply to {count(slip.changes.length, "row")}</button>
              </div>
            </>
          )}
        </section>
      )}
      {!run && !slip && (notice || (undoable && !done)) && (
        <section className="after" aria-live="polite">
          <p data-tone={notice?.tone}>{notice ? notice.text : <><span className="soft">Last change: </span>{undoable!.title}</>}</p>
          {undoable && <button className="btn" onClick={() => void saver.undo(undoable, delivery)} title={undoable.title}>Undo last change</button>}
        </section>
      )}
      {openError && <p className="issue" role="alert">{openError}</p>}

      <div className="chain">
        <section>
          <h3>Waits for</h3>
          {before.map((t) => <Near key={t.id} task={t} note={t.status === "Done" ? `Done ${short(t.end)}` : `Until ${short(t.end)}`} onOpen={open} />)}
          {!before.length && <p className="soft">Nothing. It can start any time.</p>}
        </section>
        <section>
          <h3>Holds up</h3>
          {after.map((t) => {
            const to = moves.get(t.id)
            return <Near key={t.id} task={t} note={<>{t.milestone ? "On" : "From"} {to ? <><s>{short(t.start)}</s> <b className="red">{short(to)}</b></> : short(t.start)}</>} onOpen={open} />
          })}
          {!after.length && <p className="soft">Nothing waits for this.</p>}
        </section>
      </div>
    </main>
  )
}

function Near({ task, note, onOpen }: { task: Task; note: React.ReactNode; onOpen(id: string): void }) {
  return (
    <button className="near" onClick={() => onOpen(task.id)} title={`Open ${task.title}`}>
      <span className="link">{task.milestone && <i className="dia" />}{task.title}</span>
      <span className="soft">{note}{task.owner && `, ${task.owner}`}</span>
    </button>
  )
}

/** One cell per working day. The cells inside the slack are calm, the ones past it are red. */
function Stepper({ days, slack, delivery, onDays }: { days: number; slack: number; delivery: string; onDays(n: number): void }) {
  const cells = Math.min(MAX_DAYS, Math.max(8, slack + 3, days))
  return (
    <div className="stepper" role="group" aria-label="Working days late">
      <p className="say" aria-live="polite"><b>{days ? `${count(days, "working day")} late` : "If this slips"}</b></p>
      <div className="track">
        <button className="btn step" disabled={days === 0} onClick={() => onDays(days - 1)} aria-label="One day less">−</button>
        <div className="cells" style={{ "--cells": cells } as React.CSSProperties} data-tight={cells > 12 || undefined}>
          {Array.from({ length: cells }, (_, i) => i + 1).map((n) => (
            <button key={n} data-late={n > slack || undefined} data-on={n <= days || undefined} aria-pressed={n === days}
              aria-label={`${count(n, "day")} late, ${n > slack ? `${delivery} moves` : `${delivery} holds`}`} onClick={() => onDays(n === days ? 0 : n)}><span>{n}</span></button>
          ))}
        </div>
        <button className="btn step" disabled={days >= MAX_DAYS} onClick={() => onDays(days + 1)} aria-label="One day more">+</button>
      </div>
    </div>
  )
}

const When = ({ m }: { m: Moved }) => <span className="when"><s>{short(m.from.end)}</s> <b>{short(m.to.end)}</b></span>

function Moves({ effect, delivery, onOpen }: { effect: Impact; delivery: string; onOpen(id: string): void }) {
  const { self, milestones, phases, absorbed, held } = effect
  const tasks = phases.reduce((n, p) => n + p.tasks.length, 0)
  const names = (list: Task[]) => new Intl.ListFormat("en-GB").format(list.map((t) => t.title))
  return (
    <div className="moves">
      <p className="lead">
        {tasks + milestones.length
          ? <>Pushes <b>{[tasks && count(tasks, "task"), milestones.length && count(milestones.length, "milestone")].filter(Boolean).join(" and ")}</b> in {count(phases.length, "phase")}. </>
          : <>Nothing else moves. </>}
        {effect.delivery ? <b className="red">{delivery} moves {count(effect.delivery, "working day")}.</b> : <b>{delivery} holds.</b>}
      </p>
      {self && <p className="soft">This one: <s>{span(self.from.start, self.from.end)}</s> <b className="now">{span(self.to.start, self.to.end)}</b></p>}
      {!!milestones.length && (
        <ul className="stones">
          {milestones.map((m) => (
            <li key={m.task.id}><button className="link" onClick={() => onOpen(m.task.id)}><i className="dia" />{m.task.title}</button><When m={m} /></li>
          ))}
        </ul>
      )}
      {phases.filter((p) => p.tasks.length).map((p) => (
        <div className="phase" key={p.phase}>
          <p><b>{phaseName(p.phase)}</b><span className="soft">{p.endAfter > p.endBefore ? `ends ${short(p.endAfter)}, not ${short(p.endBefore)}` : `still ends ${short(p.endBefore)}`}</span></p>
          <ul>
            {p.tasks.map((m) => <li key={m.task.id}><button className="link" onClick={() => onOpen(m.task.id)}>{m.task.title}</button> <span className="red">+{m.days}</span></li>)}
          </ul>
        </div>
      ))}
      {!!absorbed.length && <p className="soft">{names(absorbed)} {absorbed.length === 1 ? "has" : "have"} enough room to stay put.</p>}
      {!!held.length && <p className="issue">{names(held)} already started, so {held.length === 1 ? "it is" : "they are"} left alone.</p>}
    </div>
  )
}

function Stuck({ batch, tasks, onFinish, onUndo }: { batch: Batch; tasks: Map<string, Task>; onFinish(): void; onUndo(): void }) {
  const n = reconcile(batch, (id) => tasks.get(id) ?? null)
  const undoing = batch.state === "Undoing" || batch.state === "Partly undone"
  return (
    <section className="desk" role="alert">
      <p className="say red"><b>{undoing ? "The last undo" : "The last change"} is only partly saved</b></p>
      <p className="soft">{batch.title}: {count(n.new, "row has", "rows have")} the new dates, {count(n.old, "row has", "rows have")} the old ones{n.other ? `, ${n.other} edited since` : ""}.</p>
      <div className="acts">
        <button className="btn" onClick={undoing ? onFinish : onUndo}>{undoing ? "Use new dates" : "Put old dates back"}</button>
        <button className="btn main" onClick={undoing ? onUndo : onFinish}>{undoing ? "Finish undo" : "Finish saving"}</button>
      </div>
    </section>
  )
}
