import { NotionPage } from "@notionhq/custom-blocks/pages"
import { openPage } from "@notionhq/custom-blocks/navigation"
import { useTheme } from "@notionhq/custom-blocks/react"
import { useEffect, useRef, useState } from "react"
import { localDay, dayMonth, weekday } from "./dates.ts"
import { DayRing, Dial } from "./Dial.tsx"
import { clock, DEFAULT_LENGTH, elapsedExact, LENGTHS, phase, remainingSeconds } from "./session.ts"
import { useTasks, type SaveResult } from "./store.ts"
import { changes, type Patch, type Task } from "./task.ts"

type Problem = { message: string; retry: () => void }
type Receipt = { key: string; saved: Task | null }

export function App() {
  const theme = useTheme()
  const [now, setNow] = useState(() => Date.now())
  const today = localDay(new Date(now))
  const store = useTasks(today)
  const { tasks, save } = store

  const [focusKey, setFocusKey] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [busy, setBusy] = useState(false)

  const live = tasks.some((t) => phase(t.session, now) === "Running")
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), live ? 100 : 5000)
    return () => clearInterval(t)
  }, [live])

  // Coming back to the page while a session runs should land on that session.
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current || store.loading || store.failure) return
    restored.current = true
    const running = tasks.find((t) => t.session?.state === "Running")
    if (running) setFocusKey(running.key)
  }, [store.loading, store.failure, tasks])

  // Write Finished once when a run reaches zero. If this fails nothing is lost: the
  // remaining time is derived, and the next action writes the full state again.
  const settled = useRef<string | null>(null)
  useEffect(() => {
    const due = tasks.find((t) => t.session?.state === "Running" && phase(t.session, now) === "Finished")
    if (!due || busy || document.visibilityState !== "visible") return
    const id = `${due.key}:${due.session!.startedMs}`
    if (settled.current === id) return
    settled.current = id
    void save(due, changes.settle(due, now))
  }, [tasks, now, busy, save])

  /** One write at a time, with a retry that sends the same values again. */
  async function commit(task: Task, patch: Patch): Promise<SaveResult> {
    setBusy(true)
    setProblem(null)
    const result = await save(task, patch)
    setBusy(false)
    if (!result.ok) setProblem({ message: result.message, retry: () => void commit(task, patch) })
    return result
  }

  async function begin(task: Task, change: (t: number) => Patch) {
    // Only one session runs at a time, as with one timer on the desk.
    const other = tasks.find((t) => t.key !== task.key && phase(t.session, Date.now()) === "Running")
    if (other && !(await commit(other, changes.pause(other, Date.now()))).ok) return
    const at = Date.now()
    setNow(at)
    await commit(task, change(at))
  }

  async function complete(task: Task) {
    const patch = changes.complete(task, Date.now())
    const attempt = async () => {
      setReceipt({ key: task.key, saved: null })
      const result = await save(task, patch)
      setBusy(false)
      if (result.ok) setReceipt((r) => (r?.key === task.key ? { key: task.key, saved: result.task } : r))
      else {
        setReceipt(null)
        setProblem({ message: result.message, retry: () => { setBusy(true); setProblem(null); void attempt() } })
      }
    }
    setBusy(true)
    setProblem(null)
    await attempt()
  }

  function go(key: string | null) {
    setProblem(null)
    setReceipt(null)
    setFocusKey(key)
  }

  const focused = tasks.find((t) => t.key === focusKey)
  const next = tasks.find((t) => t.key !== focusKey && t.status !== "Done")

  return (
    <main className="today" data-theme={theme}>
      {store.failure && !tasks.length ? (
        <div className="notice" role="alert"><h1>Can’t load today</h1><p>{store.failure}</p></div>
      ) : store.loading && !tasks.length ? (
        <div className="notice" aria-busy="true"><p>Getting your day…</p></div>
      ) : focusKey && !focused ? (
        <div className="notice">
          <h1>That task has left today</h1>
          <p>It was moved or removed in Notion.</p>
          <button type="button" className="btn primary" onClick={() => go(null)}>Back to Today</button>
        </div>
      ) : focused ? (
        <Focus key={focused.key} task={focused} now={now} busy={busy} receipt={receipt?.key === focused.key ? receipt : null} next={next}
          onBack={() => go(null)} onNext={() => next && go(next.key)} onComplete={() => void complete(focused)}
          onStart={(m) => void begin(focused, (t) => changes.start(focused, m, t))}
          onResume={() => void begin(focused, (t) => changes.resume(focused, t))}
          onPause={() => void commit(focused, changes.pause(focused, Date.now()))}
          onEnd={() => void commit(focused, changes.endSession(focused, Date.now()))}
          onReopen={() => { setReceipt(null); void commit(focused, changes.reopen(focused)) }} />
      ) : (
        <List tasks={tasks} now={now} busy={busy} truncated={store.truncated} onOpen={go}
          onToggle={(t) => void commit(t, t.status === "Done" ? changes.reopen(t) : changes.complete(t, Date.now()))}
          onAdd={async (title) => {
            setBusy(true)
            setProblem(null)
            const order = Math.max(0, ...tasks.map((t) => (t.order < Number.MAX_SAFE_INTEGER ? t.order : 0))) + 1
            const result = await store.add(title, order)
            setBusy(false)
            // The title stays in the field, so pressing Enter again is the retry.
            if (!result.ok) setProblem({ message: result.message, retry: () => setProblem(null) })
            return result.ok
          }} />
      )}
      {problem && (
        <div className="problem" role="alert">
          <span>Not saved. {problem.message}</span>
          <button type="button" onClick={problem.retry}>Try again</button>
        </div>
      )}
    </main>
  )
}

type ListProps = {
  tasks: Task[]; now: number; busy: boolean; truncated: number | null
  onOpen: (key: string) => void; onToggle: (t: Task) => void; onAdd: (title: string) => Promise<boolean>
}

function List({ tasks, now, busy, truncated, onOpen, onToggle, onAdd }: ListProps) {
  const [draft, setDraft] = useState("")
  const done = tasks.filter((t) => t.status === "Done").length
  const minutes = Math.round(tasks.reduce((sum, t) => sum + t.focusedMinutes, 0) * 10) / 10
  const date = new Date(now)

  return (
    <section className="screen list-screen" aria-label="Today">
      <header className="day">
        <div className="day-name"><h1>{weekday(date)}</h1><p>{dayMonth(date)}</p></div>
        <div className="day-progress">
          <DayRing total={tasks.length} done={done} />
          <p><strong>{tasks.length > 0 && done === tasks.length ? "All done" : `${done} of ${tasks.length} done`}</strong><span>{minutes} min focused</span></p>
        </div>
      </header>
      <div className="sheet">
        {tasks.length === 0 && <p className="empty">Nothing planned for today. Add a task to begin.</p>}
        <ul>
          {tasks.map((t) => {
            const p = phase(t.session, now)
            return (
              <li key={t.key} className="row" data-done={t.status === "Done"} data-phase={p}>
                <button type="button" className="check" disabled={busy} onClick={() => onToggle(t)} aria-pressed={t.status === "Done"}
                  aria-label={t.status === "Done" ? `Reopen ${t.title}` : `Complete ${t.title}`}>
                  <svg viewBox="0 0 100 100" aria-hidden="true"><path d="M27 52 L44 68 L74 34" pathLength="1" /></svg>
                </button>
                <button type="button" className="open" onClick={() => onOpen(t.key)}>
                  <span className="row-text"><span className="row-title">{t.title}</span>{t.area && <span className="row-area">{t.area}</span>}</span>
                  <span className="row-side">
                    {t.status === "Done" ? (t.completed?.time ?? "") : p === "Ready" ? <Chevron /> : p === "Finished" ? "Time’s up" : clock(remainingSeconds(t.session!, now))}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        <div className="add">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          <input value={draft} placeholder="Add a task" aria-label="Add a task" maxLength={200} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={async (e) => {
              const title = draft.trim()
              if (e.key !== "Enter" || e.nativeEvent.isComposing || !title || busy) return
              if (await onAdd(title)) setDraft("")
            }} />
        </div>
        {truncated && <p className="empty">Showing the first {truncated} tasks.</p>}
      </div>
    </section>
  )
}

type FocusProps = {
  task: Task; now: number; busy: boolean; receipt: Receipt | null; next: Task | undefined
  onBack: () => void; onNext: () => void; onComplete: () => void; onStart: (minutes: number) => void
  onResume: () => void; onPause: () => void; onEnd: () => void; onReopen: () => void
}

function Focus({ task, now, busy, receipt, next, ...on }: FocusProps) {
  const [minutes, setMinutes] = useState<number>(DEFAULT_LENGTH)
  const [openError, setOpenError] = useState<string | null>(null)
  async function openRow(id: string) {
    const result = await openPage(NotionPage.fromId(id), { mode: "side_peek" })
    setOpenError(result.status === "error" ? result.error.message : null)
  }
  const s = task.session
  const done = task.status === "Done"
  const p = phase(s, now)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  const tone = done ? "done" : (p.toLowerCase() as "ready" | "running" | "paused" | "finished")
  const left = s ? 1 - elapsedExact(s, now) / (s.minutes * 60) : 1
  const press = busy || done ? undefined : p === "Ready" ? () => on.onStart(minutes) : p === "Running" ? on.onPause : p === "Paused" ? on.onResume : undefined
  const time = s ? clock(remainingSeconds(s, now)) : clock(minutes * 60)
  // Prefer the saved row. If the read-back fails, the receipt uses the acknowledged change.
  const row = receipt ? receipt.saved : task

  return (
    <section className="screen focus-screen" data-tone={tone} aria-label="Focus">
      <button type="button" className="back" onClick={on.onBack}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" /></svg>Today
      </button>
      <div className="stage">
        <Dial left={left} tone={tone} onPress={press} label={p === "Running" ? "Pause" : p === "Paused" ? "Resume" : "Start"}>
          <span className="time" role="timer" aria-live="off">{time}</span>
          <span className="state">{{ Ready: "Ready", Running: "Focusing", Paused: "Paused", Finished: "Time’s up" }[p]}</span>
        </Dial>
        <div className="about">
          <p className="area">{task.area ?? "Task"}</p>
          <h1 ref={heading} tabIndex={-1}><span>{task.title}</span></h1>
          {done ? (
            <>
              <div className="receipt" aria-live="polite">
                <p className="receipt-head">{row ? "Saved to Notion" : "Saving to Notion…"}</p>
                <dl data-pending={!row}>
                  <div><dt>Status</dt><dd>{(row ?? task).status}</dd></div>
                  <div><dt>Completed at</dt><dd>{(row ?? task).completed?.time ?? "–"}</dd></div>
                  <div><dt>Focused minutes</dt><dd>{(row ?? task).focusedMinutes}</dd></div>
                </dl>
              </div>
              <div className="actions">
                <button type="button" className="btn primary" disabled={!row} onClick={() => void openRow(task.key)}>Open the row</button>
                {next ? <button type="button" className="btn" onClick={on.onNext}>Next task</button> : <button type="button" className="btn" onClick={on.onBack}>Back to Today</button>}
              </div>
              {openError && <p role="alert">{openError}</p>}
              <button type="button" className="quiet" disabled={busy} onClick={on.onReopen}>Not done after all</button>
            </>
          ) : (
            <>
              {task.note && <p className="note">{task.note}</p>}
              {p === "Ready" && (
                <div className="lengths" role="radiogroup" aria-label="Session length in minutes">
                  {LENGTHS.map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={m === minutes} onClick={() => setMinutes(m)}>{m}<small> min</small></button>
                  ))}
                </div>
              )}
              <div className="actions">
                {p === "Ready" && <button type="button" className="btn primary" disabled={busy} onClick={() => on.onStart(minutes)}>Start focus</button>}
                {p === "Running" && <button type="button" className="btn" disabled={busy} onClick={on.onPause}>Pause</button>}
                {p === "Paused" && <button type="button" className="btn primary" disabled={busy} onClick={on.onResume}>Resume</button>}
                <button type="button" className={p === "Running" || p === "Finished" ? "btn finish" : "btn"} disabled={busy} onClick={on.onComplete}>Complete</button>
              </div>
              {p === "Ready" ? (
                task.focusedMinutes > 0 && <p className="sofar">{task.focusedMinutes} min focused so far</p>
              ) : (
                <button type="button" className="quiet" disabled={busy} onClick={on.onEnd}>{p === "Finished" ? "Keep the time and go again" : "End session, keep the time"}</button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}

const Chevron = () => <svg className="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5.5 6.5 6.5-6.5 6.5" /></svg>
