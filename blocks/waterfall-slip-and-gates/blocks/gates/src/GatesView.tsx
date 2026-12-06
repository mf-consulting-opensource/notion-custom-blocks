import { useEffect, useMemo, useState } from "react"
import { today as currentDay, workdaysBetween } from "../../../shared/calendar.ts"
import { count, long, short } from "../../../shared/format.ts"
import { type Gate, readGates, type Step } from "../../../shared/gates.ts"
import { message, type StatusIO, type TasksData } from "../../../shared/plan-data.ts"
import type { Status, Task } from "../../../shared/schedule.ts"

const State = ({ alert, children }: { alert?: boolean; children: React.ReactNode }) => (
  <main className="app"><p className="state" role={alert ? "alert" : "status"}>{children}</p></main>
)

export function GatesView({ data, io, today = currentDay() }: { data: TasksData; io: StatusIO; today?: number }) {
  if (data.status === "loading") return <State>Loading the gates…</State>
  if (data.status === "error") return <State alert><b>The plan didn't load.</b> {data.message}</State>
  if (!data.tasks.some((t) => t.milestone)) return <State><b>No gates yet.</b> Tick Milestone on a dated task and it appears here.</State>
  return <Board data={data} io={io} today={today} />
}

type Saved = { task: Task; from: Status; to: Status }

function Board({ data, io, today }: { data: Extract<TasksData, { status: "ready" }>; io: StatusIO; today: number }) {
  const [picked, setPicked] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [last, setLast] = useState<Saved | null>(null)
  const [problem, setProblem] = useState("")
  // A saved status the live query hasn't delivered yet.
  const [ahead, setAhead] = useState<{ id: string; status: Status } | null>(null)

  useEffect(() => {
    if (!ahead) return
    if (data.tasks.find((t) => t.id === ahead.id)?.status === ahead.status) return setAhead(null)
    const timer = setTimeout(() => setAhead(null), 8000)
    return () => clearTimeout(timer)
  }, [data.tasks, ahead])

  const tasks = useMemo(() => (ahead ? data.tasks.map((t) => (t.id === ahead.id ? { ...t, status: ahead.status } : t)) : data.tasks), [data.tasks, ahead])
  const { gates, cycle } = useMemo(() => readGates(tasks, today), [tasks, today])
  if (cycle) {
    const name = (id: string) => tasks.find((t) => t.id === id)!.title
    return <State alert><b>These tasks wait for each other:</b> {[...cycle, cycle[0]].map(name).join(" → ")}. Remove one link to see the gates.</State>
  }

  const passed = gates.filter((g) => g.passed)
  const upcoming = gates.filter((g) => !g.passed)
  const final = gates.at(-1)!
  const selected = gates.find((g) => g.task.id === picked) ?? upcoming[0] ?? final
  const blocker = final.passed ? null : final.holding?.task ?? final.task
  const held = upcoming.filter((g) => g.holding?.task.id === blocker?.id)

  async function set(task: Task, to: Status) {
    if (saving) return
    setSaving(task.id)
    setProblem("")
    // Keep the gate on screen: passing it would otherwise jump to the next one.
    setPicked(selected.task.id)
    try {
      await io.setStatus(task.id, task.status, to)
      setAhead({ id: task.id, status: to })
      setLast({ task, from: task.status, to })
    } catch (e) {
      setProblem(`${task.title} wasn't saved. ${message(e)}`)
    }
    setSaving(null)
  }
  async function undo() {
    if (!last || saving) return
    setSaving(last.task.id)
    setProblem("")
    try {
      await io.setStatus(last.task.id, last.to, last.from)
      setAhead({ id: last.task.id, status: last.from })
      setLast(null)
    } catch (e) {
      setProblem(`${last.task.title} wasn't put back. ${message(e)}`)
    }
    setSaving(null)
  }
  const open = (id: string) => {
    setProblem("")
    io.openRow(id).catch((e) => setProblem(`The row didn't open: ${message(e)}`))
  }

  return (
    <main className="app">
      <header className="top">
        <div aria-live="polite">
          <p className="soft">Between us and {final.task.title.toLowerCase()}</p>
          <h1>{blocker ? blocker.title : "Nothing. Every gate is passed."}</h1>
          {blocker && (
            <p className="sub">
              {blocker.owner || "Nobody"} has it, due {long(blocker.end)}.{" "}
              {held.length > 1 && (held.length === upcoming.length ? "Every open gate waits for it." : `${held.length} of the ${upcoming.length} open gates wait for it.`)}
            </p>
          )}
        </div>
        <div className="delivery" data-late={final.late > 0 || undefined}>
          <p className="soft">{final.task.title}</p>
          <p className="date">{final.late > 0 && <s>{short(final.task.end)}</s>}<strong key={final.expected}>{long(final.expected)}</strong></p>
          {!final.passed && <p className="soft">{count(Math.max(0, workdaysBetween(today, final.expected)), "working day")} from today</p>}
        </div>
      </header>

      {(data.incomplete || !!data.undated.length) && (
        <p className="issue">{data.incomplete ? "Only part of the plan is loaded, so counts may be too low. " : ""}{data.undated.length ? `Without dates, so not counted: ${data.undated.map((t) => t.title).join(", ")}.` : ""}</p>
      )}

      {!!passed.length && (
        <div className="passed" role="group" aria-label="Gates behind us">
          {passed.map((g) => (
            <button key={g.task.id} aria-pressed={g === selected} onClick={() => setPicked(g.task.id)}>
              <Tick />{g.task.title}<span className="soft">{short(g.task.end)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="gates" role="group" aria-label="Gates ahead of us">
        {upcoming.map((g) => <GateColumn key={g.task.id} gate={g} today={today} selected={g === selected} onPick={() => setPicked(g.task.id)} />)}
      </div>

      <Panel key={selected.task.id} gate={selected} gates={gates} saving={saving} last={last} problem={problem} onSet={set} onUndo={undo} onOpen={open} />
      <footer className="key">
        <span><i data-state="holding" />Holding the gate</span>
        <span><i data-state="ready" />Can be finished now</span>
        <span><i data-state="waiting" />Waits for others</span>
        <span><i data-state="done" />Done</span>
      </footer>
    </main>
  )
}

const Tick = () => <svg className="tick" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.5 4.8 9 10 3" /></svg>

const standing = (g: Gate) => (g.late ? `${count(g.late, "day")} late` : "On track")
const bufferText = (g: Gate) => (g.buffer === Infinity ? "Ready" : g.buffer <= 0 ? "No buffer" : `${count(g.buffer, "day")} of buffer`)

function GateColumn({ gate: g, today, selected, onPick }: { gate: Gate; today: number; selected: boolean; onPick(): void }) {
  const away = workdaysBetween(today, g.expected)
  return (
    <button className="gate" aria-pressed={selected} onClick={onPick}>
      <span className="when" data-late={g.late > 0 || undefined}>{long(g.expected)}</span>
      <span className="title">{g.task.title}</span>
      <Fence gate={g} />
      <span className="tally"><b>{g.done} of {g.done + g.open}</b> tasks done</span>
      <span className="status"><b className={g.late ? "red" : ""}>{standing(g)}</b><span className={g.buffer <= 0 ? "red" : "soft"}>{bufferText(g)}</span></span>
      <span className="by">
        {g.holding
          ? <><span className="soft">Held by</span><b>{g.holding.task.title}</b><span className="soft">{g.holding.task.owner || "Nobody yet"}</span></>
          : <><span className="soft">Nothing in the way</span><b>Ready to pass</b><span className="soft">{away > 0 ? `${count(away, "day")} early` : g.task.owner}</span></>}
      </span>
    </button>
  )
}

/** One post per task. Finished ones are sunk into the ground; the red one is holding the gate. */
function Fence({ gate }: { gate: Gate }) {
  const posts = gate.steps.filter((s) => !s.task.milestone)
  return (
    <span className="fence" role="img" aria-label={`${gate.done} done, ${gate.open} open`}>
      {posts.map((s) => <i key={s.task.id} data-state={s === gate.holding ? "holding" : s.state} />)}
    </span>
  )
}

const roomText = (s: Step) => (s.room <= 0 ? "no room" : `${count(s.room, "day")} of room`)

function Panel({ gate, gates, saving, last, problem, onSet, onUndo, onOpen }: {
  gate: Gate; gates: Gate[]; saving: string | null; last: Saved | null; problem: string
  onSet(t: Task, to: Status): void; onUndo(): void; onOpen(id: string): void
}) {
  const open = gate.steps.filter((s) => s.state !== "done")
  const ready = open.filter((s) => s.state === "ready" && s !== gate.holding)
  // Work behind an earlier open gate is listed there, so each gate shows what is new to it.
  const earlier = gates.filter((g) => !g.passed && g !== gate && gate.steps.some((s) => s.task.id === g.task.id))
  const covered = new Set(earlier.flatMap((g) => g.steps.map((s) => s.task.id)))
  const waiting = open.filter((s) => s.state === "waiting")
  const own = waiting.filter((s) => !covered.has(s.task.id))
  const carried = waiting.filter((s) => covered.has(s.task.id) && !s.task.milestone).length
  const now = gate.holding?.task ?? gate.task
  const verb = (t: Task) => (t.milestone ? "Mark passed" : "Mark done")

  return (
    <section className="panel" aria-label={gate.task.title}>
      <div className="now" aria-live="polite">
        {gate.passed ? (
          <>
            <p className="soft">{gate.task.title}</p>
            <h2>Passed</h2>
            <p className="soft">Planned for {long(gate.task.end)}. {count(gate.done, "task")} finished before it.</p>
            <div className="acts"><button className="btn" onClick={() => onOpen(gate.task.id)}>Open row</button></div>
          </>
        ) : (
          <div className="blocker" key={now.id}>
            <p className="soft">{gate.holding ? `Holding ${gate.task.title}` : "Everything before it is done"}</p>
            <h2>{now.title}</h2>
            <p>{now.owner || "Nobody yet"}, {now.status.toLowerCase()}, due {long(now.end)}{gate.holding && <>, <span className={gate.holding.room <= 0 ? "red" : ""}>{roomText(gate.holding)}</span></>}.</p>
            {now.notes && <p className="soft">{now.notes}</p>}
            <div className="acts">
              <button className="btn main" disabled={!!saving} onClick={() => onSet(now, "Done")}>{saving === now.id ? "Saving…" : verb(now)}</button>
              <button className="btn" onClick={() => onOpen(now.id)}>Open row</button>
            </div>
          </div>
        )}
        {last && <p className="last"><Tick /><span>{last.task.title} is {last.task.milestone ? "passed" : "done"}.</span><button className="undo" disabled={!!saving} onClick={onUndo}>Undo</button></p>}
        {problem && <p className="issue" role="alert">{problem}</p>}
      </div>

      {!gate.passed && (
        <>
          <div className="list">
            <h3>Can be finished now</h3>
            {ready.map((s) => (
              <div className="row" key={s.task.id}>
                <button className="link" onClick={() => onOpen(s.task.id)}>{s.task.title}</button>
                <button className="small" disabled={!!saving} onClick={() => onSet(s.task, "Done")} aria-label={`${verb(s.task)}: ${s.task.title}`}>{saving === s.task.id ? "Saving…" : verb(s.task)}</button>
                <span className="soft">{s.task.owner}, due {short(s.task.end)}, {roomText(s)}</span>
              </div>
            ))}
            {!ready.length && <p className="soft">{gate.holding ? `Only ${gate.holding.task.title}.` : "Nothing left."}</p>}
          </div>
          <div className="list">
            <h3>Then</h3>
            {own.map((s) => (
              <div className="row" key={s.task.id}>
                <button className="link" onClick={() => onOpen(s.task.id)}>{s.task.title}</button>
                <span className="soft end">{short(s.task.end)}</span>
                <span className="soft">Waits for {s.waitsFor.length > 2 ? `${s.waitsFor.length} others` : s.waitsFor.map((t) => t.title).join(" and ")}</span>
              </div>
            ))}
            {!!carried && <p className="soft">{own.length ? "And " : ""}{count(carried, "more task")} behind {earlier.length === 1 ? earlier[0].task.title : "the earlier gates"}.</p>}
            {!own.length && !carried && <p className="soft">{gate.task.title} itself.</p>}
          </div>
        </>
      )}
    </section>
  )
}
